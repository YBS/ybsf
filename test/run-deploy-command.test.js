const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");

const { runDeployCommand, _private } = require("../src/deploy/run-deploy-command");

const DEPLOY_ID = "0AfcX00000CGPA1SAP";

function inTempDir(fn) {
  return async () => {
    const previous = process.cwd();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-run-deploy-"));
    process.chdir(dir);
    try {
      await fn(dir);
    } finally {
      process.chdir(previous);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

function fakePrepareDeploy(dir) {
  return async ({ targetOrg }) => {
    const runDir = path.join(dir, "tmp", "run");
    fs.mkdirSync(runDir, { recursive: true });
    return {
      runDir,
      debugPath: null,
      cleanup: () => {},
      configPath: path.join(dir, "ybsf-metadata-config.json"),
      config: { apiVersion: "66.0" },
      targetOrg,
      desiredManifestPath: path.join(dir, "manifest", "package.xml"),
      destructiveSkipped: true,
      destructivePath: null,
      destructiveManifestXml: "",
      destructiveCount: 0,
      warnings: [],
    };
  };
}

function reportJson(overrides) {
  return JSON.stringify({
    status: 0,
    result: {
      id: DEPLOY_ID,
      status: "InProgress",
      done: false,
      success: false,
      numberComponentsDeployed: 3859,
      numberComponentsTotal: 3859,
      numberTestsCompleted: 0,
      numberTestsTotal: 2,
      numberTestErrors: 0,
      details: { componentFailures: [], runTestResult: { failures: [] } },
      ...overrides,
    },
  });
}

/**
 * Fake sf: answers org lookups, runs `deploy start` through `onStart`, and
 * serves `deploy report` responses from a queue (the last one repeats).
 */
function fakeSf({ onStart, reports }) {
  const calls = [];
  const queue = [...reports];
  const runSfCommand = async ({ cmdArgs, onProgress }) => {
    calls.push(cmdArgs.join(" "));
    const command = cmdArgs.slice(0, 3).join(" ");
    if (command === "org display --target-org") {
      return { stdout: JSON.stringify({ result: { username: "user@example.com", instanceUrl: "https://x.sandbox.my.salesforce.com" } }) };
    }
    if (cmdArgs[0] === "data") {
      return { stdout: JSON.stringify({ result: { records: [{ IsSandbox: true }] } }) };
    }
    if (command === "project deploy start") {
      return onStart(onProgress);
    }
    if (command === "project deploy report") {
      const next = queue.length > 1 ? queue.shift() : queue[0];
      return { stdout: next };
    }
    throw new Error(`unexpected sf call: ${cmdArgs.join(" ")}`);
  };
  return { runSfCommand, calls };
}

function crashMidTests(onProgress) {
  for (const line of [
    "▶ Preparing…",
    `Deploy ID: ${DEPLOY_ID}`,
    "▶ Deploying Metadata…",
    "Components: 3859/3859 (100%)",
    "▶ Running Tests…",
  ]) {
    onProgress(line);
  }
  const error = new Error("(libuv) kqueue(): Too many open files");
  error.status = 10;
  error.stdout = "";
  error.stderr =
    "(libuv) kqueue(): Too many open files\nError (MetadataTransferError): Metadata API request failed: fetch failed\n";
  throw error;
}

function baseOptions(dir, runSfCommand, lines) {
  return {
    mode: "validate",
    targetOrg: "my-sandbox",
    configPath: path.join(dir, "ybsf-metadata-config.json"),
    testLevel: "RunSpecifiedTests",
    tests: "MyTest",
    status: (line) => lines.push(line),
    runSfCommand,
    prepareDeployImpl: fakePrepareDeploy(dir),
    pollIntervalMs: 1,
  };
}

test(
  "keeps polling the org when sf exits mid-deploy, and succeeds if the org does",
  inTempDir(async (dir) => {
    const lines = [];
    const { runSfCommand, calls } = fakeSf({
      onStart: crashMidTests,
      reports: [
        reportJson({}),
        reportJson({ numberTestsCompleted: 1 }),
        reportJson({ status: "Succeeded", done: true, success: true, numberTestsCompleted: 2 }),
      ],
    });
    const result = await runDeployCommand(baseOptions(dir, runSfCommand, lines));
    const text = lines.join("\n");
    assert.equal(result.deployId, DEPLOY_ID);
    assert.match(text, /Salesforce CLI exited before the validation finished \(exit code 10: Error \(MetadataTransferError\): Metadata API request failed: fetch failed\)/);
    assert.match(text, /still running in the org; polling its status/);
    assert.match(text, /validate: Status: InProgress \| Components: 3859\/3859 \| Running Tests: 1\/2/);
    assert.match(text, /report: \*+ Status: Succeeded/);
    assert.ok(calls.filter((c) => c.startsWith("project deploy report")).length >= 3);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /exit code 10 but the org reports the validation succeeded/);
  })
);

test(
  "reports the org's failure after sf exits mid-deploy",
  inTempDir(async (dir) => {
    const lines = [];
    const { runSfCommand } = fakeSf({
      onStart: crashMidTests,
      reports: [reportJson({}), reportJson({ status: "Failed", done: true, success: false, numberTestsCompleted: 2 })],
    });
    await assert.rejects(runDeployCommand(baseOptions(dir, runSfCommand, lines)), (err) => {
      assert.equal(err.alreadyReported, true);
      assert.match(err.message, /Status: Failed/);
      return true;
    });
    assert.match(lines.join("\n"), /report: \*+ Status: Failed/);
  })
);

test(
  "a normal run reports once and adds no warning",
  inTempDir(async (dir) => {
    const lines = [];
    const { runSfCommand, calls } = fakeSf({
      onStart: (onProgress) => {
        onProgress(`Deploy ID: ${DEPLOY_ID}`);
        onProgress("Status: Succeeded");
        return { stdout: `Status: Succeeded\nDeploy ID: ${DEPLOY_ID}\n` };
      },
      reports: [reportJson({ status: "Succeeded", done: true, success: true })],
    });
    const result = await runDeployCommand(baseOptions(dir, runSfCommand, lines));
    assert.equal(calls.filter((c) => c.startsWith("project deploy report")).length, 1);
    assert.deepEqual(result.warnings, []);
    assert.doesNotMatch(lines.join("\n"), /exited before/);
  })
);

test(
  "without a deploy ID the sf error is surfaced",
  inTempDir(async (dir) => {
    const lines = [];
    const { runSfCommand } = fakeSf({
      onStart: () => {
        const error = new Error("Error (AuthError): session expired");
        error.status = 1;
        throw error;
      },
      reports: [],
    });
    await assert.rejects(runDeployCommand(baseOptions(dir, runSfCommand, lines)), /session expired/);
    assert.match(lines.join("\n"), /deploy ID could not be determined/);
  })
);

test("lastSfErrorLine skips warnings and prefers the Error line", () => {
  assert.equal(
    _private.lastSfErrorLine({
      stderr: " ›   Warning: Foo - coverage\n(libuv) kqueue(): Too many open files\nError (MetadataTransferError): fetch failed\n",
    }),
    "Error (MetadataTransferError): fetch failed"
  );
  assert.equal(_private.lastSfErrorLine({ stderr: "" }), "");
});

test("isReportDone accepts done flags and terminal statuses", () => {
  assert.equal(_private.isReportDone({ result: { done: true } }), true);
  assert.equal(_private.isReportDone({ result: { status: "Failed" } }), true);
  assert.equal(_private.isReportDone({ result: { status: "InProgress", done: false } }), false);
  assert.equal(_private.isReportDone(null), false);
});
