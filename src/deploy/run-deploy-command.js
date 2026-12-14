const { formatDuration } = require("../commands/helpers/command-utils");
const { prepareDeploy, runSfCommand: defaultRunSfCommand } = require("./prepare-deploy");
const { confirmTargetOrg, resolveApplyDestructive } = require("../commands/helpers/interactive");
const { fetchTargetOrgDetails } = require("../commands/helpers/target-org");
const { resolveDeployTestOptions } = require("../commands/helpers/deploy-test-options");
const {
  describeDeployReportProgress,
  parseDeployIdFromText,
  summarizeDeployReport,
} = require("../commands/helpers/deploy-report");
const { createRunArtifactsDir, cleanupRunArtifactsDir } = require("../commands/helpers/run-artifacts");
const { createDeployProgressTracker } = require("../sf/sf-progress");

const HEARTBEAT_MS = 15_000;
const DEPLOY_WAIT_MINUTES = 60;

const MODES = {
  deploy: {
    logPrefix: "deploy",
    commandLabel: "deploy",
    progressLabel: "deploy",
    noun: "deploy",
    preflightDirPrefix: "ybsf-deploy-preflight",
    targetOrgArtifactPrefix: "deploy-target-org",
    startArtifact: "project-deploy-start",
    reportArtifact: "project-deploy-report",
    startMessage: (org) => `Deploying to ${org}`,
    timeLabel: "Deploy time",
    extraArgs: [],
  },
  validate: {
    logPrefix: "validate-deploy",
    commandLabel: "validate-deploy",
    progressLabel: "validate",
    noun: "validation",
    preflightDirPrefix: "ybsf-validate-deploy-preflight",
    targetOrgArtifactPrefix: "validate-target-org",
    startArtifact: "project-validate-deploy",
    reportArtifact: "project-validate-deploy-report",
    startMessage: (org) => `Validating deployment to ${org}`,
    timeLabel: "Validation deploy time",
    extraArgs: ["--dry-run"],
  },
};

function emitDestructiveManifestPreview(step, prepared) {
  if (typeof step !== "function" || !prepared || !prepared.destructivePath) {
    return;
  }
  step(`Destructive manifest: ${prepared.destructivePath}`);
  const xml = String(prepared.destructiveManifestXml || "").trim();
  if (!xml) {
    return;
  }
  step("Destructive manifest contents:");
  for (const line of xml.split(/\r?\n/)) {
    step(line);
  }
}

function describeSfExit(err) {
  if (!err) {
    return "unknown error";
  }
  if (err.signal) {
    return `signal ${err.signal}`;
  }
  if (err.status !== undefined && err.status !== null) {
    return `exit code ${err.status}`;
  }
  return "process error";
}

/**
 * Last meaningful stderr line from sf, for a short explanation when sf dies
 * (for example "Error (MetadataTransferError): Metadata API request failed: fetch failed").
 */
function lastSfErrorLine(err) {
  const text = String((err && err.stderr) || "");
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^[^\p{L}\p{N}]*Warning:/u.test(line));
  const errorLine = [...lines].reverse().find((line) => /^Error\b/u.test(line));
  return errorLine || lines[lines.length - 1] || "";
}

function parseJsonLoose(raw) {
  const text = String(raw || "").trim();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function fetchDeployReportJson({ runSfCommand, deployId, targetOrg, artifactsDir, artifactBaseName }) {
  try {
    const result = await runSfCommand({
      cmdArgs: ["project", "deploy", "report", "--job-id", deployId, "--target-org", targetOrg, "--json"],
      cwd: process.cwd(),
      artifactsDir,
      artifactBaseName,
      streamLiveOutput: false,
    });
    return parseJsonLoose(result.stdout);
  } catch (err) {
    // A failed request can still carry a JSON body on stdout.
    return parseJsonLoose(err && err.stdout);
  }
}

function isReportDone(reportJson) {
  const result = reportJson && reportJson.result;
  if (!result) {
    return false;
  }
  if (result.done === true || result.done === "true") {
    return true;
  }
  return ["Succeeded", "SucceededPartial", "Failed", "Canceled"].includes(String(result.status || ""));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Shared implementation of `ybsf deploy` and `ybsf validate-deploy`.
 */
async function runDeployCommand({
  mode,
  configPath,
  targetOrg,
  applyDestructive,
  skipDestructive = false,
  testLevel,
  tests,
  status,
  debug = false,
  // Injection points for tests.
  runSfCommand = defaultRunSfCommand,
  prepareDeployImpl = prepareDeploy,
  pollIntervalMs = HEARTBEAT_MS,
  maxPollMs = DEPLOY_WAIT_MINUTES * 60_000,
}) {
  const settings = MODES[mode];
  if (!settings) {
    throw new Error(`Unknown deploy mode: ${mode}`);
  }
  const startedAt = Date.now();
  const step = (message) => {
    if (typeof status === "function") {
      status(`[${settings.logPrefix}] ${message}`);
    }
  };
  if (!targetOrg || !String(targetOrg).trim()) {
    throw new Error("target org is required");
  }

  const preflightRunDir = createRunArtifactsDir(settings.preflightDirPrefix, process.cwd());
  let prepared = null;
  try {
    step("Getting target org details");
    const targetDetails = await fetchTargetOrgDetails({
      targetOrg,
      runSfCommand,
      artifactsDir: preflightRunDir,
      artifactBaseNamePrefix: settings.targetOrgArtifactPrefix,
    });
    const confirmed = await confirmTargetOrg({
      commandLabel: settings.commandLabel,
      details: targetDetails,
      step,
    });
    if (!confirmed) {
      throw new Error("Deployment canceled by user.");
    }

    prepared = await prepareDeployImpl({
      configPath,
      targetOrg,
      skipDestructive,
      debug,
      status: (message) => step(message),
    });
    const cmdArgs = [
      "project",
      "deploy",
      "start",
      "--target-org",
      prepared.targetOrg,
      "--api-version",
      prepared.config.apiVersion,
      "--manifest",
      prepared.desiredManifestPath,
      ...settings.extraArgs,
      "--wait",
      String(DEPLOY_WAIT_MINUTES),
      "--concise",
      "--ignore-conflicts",
    ];
    const testOptions = resolveDeployTestOptions({ testLevel, tests });
    cmdArgs.push(...testOptions.cmdArgs);

    let includeDestructive = false;
    if (prepared.destructivePath) {
      emitDestructiveManifestPreview(step, prepared);
      includeDestructive = await resolveApplyDestructive({
        explicitApplyDestructive: Boolean(applyDestructive),
        destructiveCount: prepared.destructiveCount,
        commandLabel: settings.commandLabel,
        step,
      });
    }

    if (prepared.destructivePath && includeDestructive) {
      cmdArgs.push("--post-destructive-changes", prepared.destructivePath);
    } else if (prepared.destructivePath && !includeDestructive) {
      prepared.warnings.push(
        `Destructive candidates found (${prepared.destructiveCount}) but not applied. Use --apply-destructive to apply them automatically.`
      );
    } else if (skipDestructive && applyDestructive) {
      prepared.warnings.push("Ignoring --apply-destructive because --skip-destructive was set.");
    }

    step(settings.startMessage(prepared.targetOrg));
    const deployStartedAt = Date.now();
    const tracker = createDeployProgressTracker({ label: settings.progressLabel, emit: step });
    let deployResult = null;
    let deployError = null;
    const heartbeat = setInterval(() => {
      tracker.heartbeat(formatDuration(Date.now() - deployStartedAt));
    }, HEARTBEAT_MS);
    try {
      deployResult = await runSfCommand({
        cmdArgs,
        cwd: process.cwd(),
        artifactsDir: prepared.runDir,
        artifactBaseName: settings.startArtifact,
        streamLiveOutput: false,
        onProgress: (line) => tracker.handleLine(line),
      });
    } catch (err) {
      deployError = err;
    } finally {
      clearInterval(heartbeat);
    }

    const deployRawOutput = `${deployResult && deployResult.stdout ? deployResult.stdout : ""}\n${
      deployError && deployError.stdout ? deployError.stdout : ""
    }\n${deployError && deployError.stderr ? deployError.stderr : ""}`;
    const deployId = tracker.state.deployId || parseDeployIdFromText(deployRawOutput);

    let reportJson = null;
    let sfExitedEarly = false;
    if (deployId) {
      reportJson = await fetchDeployReportJson({
        runSfCommand,
        deployId,
        targetOrg: prepared.targetOrg,
        artifactsDir: prepared.runDir,
        artifactBaseName: settings.reportArtifact,
      });

      if (deployError && reportJson && !isReportDone(reportJson)) {
        // sf stopped watching (crashed or was killed) while the org is still
        // working. Keep polling so the run ends with the real result instead of
        // stopping mid-deploy.
        sfExitedEarly = true;
        const reason = lastSfErrorLine(deployError);
        step(
          `${settings.progressLabel}: Salesforce CLI exited before the ${settings.noun} finished (${describeSfExit(deployError)}${
            reason ? `: ${reason}` : ""
          })`
        );
        step(`${settings.progressLabel}: The ${settings.noun} is still running in the org; polling its status (Deploy ID ${deployId})`);
        const pollStartedAt = Date.now();
        while (reportJson && !isReportDone(reportJson)) {
          if (Date.now() - deployStartedAt > maxPollMs) {
            break;
          }
          await sleep(pollIntervalMs);
          const next = await fetchDeployReportJson({
            runSfCommand,
            deployId,
            targetOrg: prepared.targetOrg,
            artifactsDir: prepared.runDir,
            artifactBaseName: `${settings.reportArtifact}-poll`,
          });
          if (next) {
            reportJson = next;
          }
          step(
            `${settings.progressLabel}: ${describeDeployReportProgress(reportJson)} (${formatDuration(
              Date.now() - deployStartedAt
            )})`
          );
          if (!next && Date.now() - pollStartedAt > 5 * pollIntervalMs) {
            break;
          }
        }
      }
    }

    step(`${settings.timeLabel}: ${formatDuration(Date.now() - deployStartedAt)}`);
    step(`Total time: ${formatDuration(Date.now() - startedAt)}`);

    let deployReportSummary = null;
    if (deployId) {
      step(`Getting deployment status (${deployId})`);
      if (reportJson) {
        deployReportSummary = summarizeDeployReport(reportJson);
        for (const line of deployReportSummary.lines) {
          step(line);
        }
      } else {
        step("Getting deployment status failed; see the Salesforce CLI output above or run `sf project deploy report`.");
      }
    } else {
      step("Getting deployment status skipped because the deploy ID could not be determined.");
    }

    if (reportJson && !isReportDone(reportJson)) {
      const error = new Error(
        `The ${settings.noun} was still running when ybsf stopped waiting. Check it with: sf project deploy report --job-id ${deployId} --target-org ${prepared.targetOrg}`
      );
      throw error;
    }

    const reportSucceeded = Boolean(deployReportSummary && deployReportSummary.success);
    if (deployError && !reportSucceeded) {
      const error = new Error(
        deployReportSummary && deployReportSummary.errorMessage
          ? deployReportSummary.errorMessage
          : deployError.message
      );
      error.alreadyReported = Boolean(deployReportSummary);
      throw error;
    }
    if (deployError && reportSucceeded) {
      prepared.warnings.push(
        `Salesforce CLI exited with ${describeSfExit(deployError)} but the org reports the ${settings.noun} succeeded.${
          sfExitedEarly ? " ybsf polled the org for the result." : ""
        } Source tracking may not have been updated for this ${settings.noun}.`
      );
    }

    return {
      configPath: prepared.configPath,
      targetOrg: prepared.targetOrg,
      runDir: debug ? prepared.runDir : null,
      debugPath: debug ? prepared.debugPath : null,
      desiredManifestPath: prepared.desiredManifestPath,
      destructiveSkipped: prepared.destructiveSkipped,
      destructivePath: prepared.destructivePath,
      destructiveApplied: includeDestructive,
      destructiveManifestXml: prepared.destructiveManifestXml,
      destructiveCount: prepared.destructiveCount,
      testLevel: testOptions.testLevel,
      tests: testOptions.tests,
      deployId,
      deployReport: deployReportSummary,
      warnings: prepared.warnings,
    };
  } finally {
    cleanupRunArtifactsDir(preflightRunDir, debug);
    if (prepared && typeof prepared.cleanup === "function") {
      prepared.cleanup();
    }
  }
}

module.exports = {
  runDeployCommand,
  _private: {
    describeSfExit,
    isReportDone,
    lastSfErrorLine,
    parseJsonLoose,
  },
};
