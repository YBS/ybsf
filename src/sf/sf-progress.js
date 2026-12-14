// Parsing of Salesforce CLI progress output for deploy and retrieve.
//
// ybsf runs `sf` with stdout/stderr piped. Two output shapes have to be read:
//
// - Ink frames (older CLIs rendering to a pipe): lines such as
//   "Status: In Progress", "▸ Components: 120/3859 (3%)", "Successful: 1/2".
// - CI mode (ybsf sets CI=true for every sf child; see buildSfChildEnv):
//   plain lines such as "▶ Running Tests…", "✔ Deploying Metadata (3m 47s)",
//   "   Components: 120/3859 (3%)", "   Deploy ID: 0Af...".
//
// Leading status symbols differ by platform and terminal (✔ vs √, ▶ vs >), so
// stage lines are matched on their text with any leading symbols removed.

const DEPLOY_STAGES = [
  "Preparing",
  "Waiting for the org to respond",
  "Deploying Metadata",
  "Running Tests",
  "Updating Source Tracking",
  "Done",
];

const RETRIEVE_STAGES = [
  "Preparing retrieve request",
  "Sending request to org",
  "Waiting for the org to respond",
  "Retrieving Metadata",
  "Done",
];

function stripAnsi(input) {
  const text = String(input || "");
  const noCsi = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
  return noCsi.replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "");
}

function stripLeadingSymbols(text) {
  return String(text || "").replace(/^[^\p{L}\p{N}]+/u, "");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parse a CI-mode stage line ("▶ Running Tests…", "✔ Running Tests (5.00s)",
 * "◯ Updating Source Tracking - Skipped"). Returns null for anything else,
 * including Ink frame lines like "✔Preparing 164ms", which carry no state.
 */
function parseStageLine(text, stages) {
  const body = stripLeadingSymbols(stripAnsi(text).trim());
  if (!body) {
    return null;
  }
  // Longest names first so "Preparing retrieve request" wins over "Preparing".
  const ordered = [...stages].sort((a, b) => b.length - a.length);
  for (const stage of ordered) {
    const pattern = new RegExp(`^${escapeRegExp(stage)}(?:\\s*(…|\\.\\.\\.)|\\s+\\(([^)]*)\\)|\\s+-\\s+Skipped)\\s*$`, "u");
    const match = body.match(pattern);
    if (!match) {
      continue;
    }
    if (match[1]) {
      return { stage, state: "running" };
    }
    if (match[2] !== undefined) {
      return { stage, state: "finished", duration: match[2] };
    }
    return { stage, state: "skipped" };
  }
  return null;
}

function extractKeyValue(body, label) {
  const match = body.match(new RegExp(`^(?:\\S+\\s+)?${escapeRegExp(label)}:\\s+(.+)$`, "u"));
  return match ? match[1].trim() : null;
}

/**
 * Normalize one line of deploy output into an event:
 *   { type: "status" | "stage" | "deployId" | "components" | "tests" | "successful" | "failed", ... }
 * Returns null for lines that carry no progress information.
 */
function parseDeployProgressLine(line) {
  const text = stripAnsi(String(line || "")).trim();
  if (!text) {
    return null;
  }

  const stage = parseStageLine(text, DEPLOY_STAGES);
  if (stage) {
    return { type: "stage", ...stage };
  }

  const body = stripLeadingSymbols(text);

  const status = extractKeyValue(body, "Status");
  if (status !== null) {
    if (!/[A-Za-z]/.test(status)) {
      return null;
    }
    return { type: "status", value: status };
  }

  const deployIdMatch = body.match(/^Deploy ID:\s*([A-Za-z0-9]{15,18})\b/u);
  if (deployIdMatch) {
    return { type: "deployId", value: deployIdMatch[1] };
  }

  const components = extractKeyValue(body, "Components");
  if (components !== null) {
    return /^\d+\/\d+/.test(components) ? { type: "components", value: components } : null;
  }

  const tests = extractKeyValue(body, "Tests");
  if (tests !== null) {
    return /^(?:\d+\/\d+|Running)/.test(tests) ? { type: "tests", value: tests } : null;
  }

  if (/Running Tests/i.test(body) && /\b\d+(?:\.\d+)?s\b/.test(body)) {
    return { type: "tests", value: "Running" };
  }

  const successful = extractKeyValue(body, "Successful");
  if (successful !== null) {
    return /^\d+\/\d+/.test(successful) ? { type: "successful", value: successful } : null;
  }

  const failed = extractKeyValue(body, "Failed");
  if (failed !== null) {
    return /^\d+\/\d+/.test(failed) ? { type: "failed", value: failed } : null;
  }

  return null;
}

/**
 * Tracks deploy progress from parsed events and formats ybsf status lines.
 * `emit` receives each line ybsf should print (without the "[deploy]" prefix).
 */
function createDeployProgressTracker({ label, emit }) {
  const state = {
    status: "",
    stage: "",
    components: "",
    tests: "",
    successful: "",
    failed: "",
    deployId: null,
  };

  const progressText = () => {
    if (state.successful || state.failed) {
      const parts = [];
      if (state.successful) {
        // When the stage is shown (CI mode) it already says "Running Tests".
        parts.push(state.stage === "Running Tests" ? `Successful: ${state.successful}` : `Running Tests: ${state.successful}`);
      }
      if (state.failed) {
        parts.push(`Failed: ${state.failed}`);
      }
      return parts.join(" | ");
    }
    if (state.tests && state.stage !== "Deploying Metadata") {
      return `Tests: ${state.tests}`;
    }
    return state.components ? `Components: ${state.components}` : "";
  };

  const describe = () => {
    const parts = [];
    if (state.status) {
      parts.push(`Status: ${state.status}`);
    }
    if (state.stage && state.stage !== "Done") {
      parts.push(state.stage);
    }
    const progress = progressText();
    if (progress) {
      parts.push(progress);
    }
    return parts.join(" | ");
  };

  const say = (message) => {
    if (typeof emit === "function") {
      emit(`${label}: ${message}`);
    }
  };

  return {
    state,
    handleLine(line) {
      const event = typeof line === "string" ? parseDeployProgressLine(line) : line;
      if (!event) {
        return;
      }
      switch (event.type) {
        case "stage": {
          if (event.state === "running" && event.stage !== state.stage) {
            state.stage = event.stage;
            if (event.stage !== "Done") {
              say(describe());
            }
          }
          return;
        }
        case "status": {
          if (event.value !== state.status) {
            state.status = event.value;
            say(describe());
          }
          return;
        }
        case "deployId":
          state.deployId = event.value;
          return;
        case "components":
          state.components = event.value;
          return;
        case "tests":
          state.tests = event.value;
          return;
        case "successful":
          state.successful = event.value;
          return;
        case "failed":
          state.failed = event.value;
          return;
        default:
      }
    },
    heartbeat(elapsedText) {
      const description = describe();
      say(description ? `${description} (${elapsedText})` : `Waiting (${elapsedText})`);
    },
  };
}

module.exports = {
  DEPLOY_STAGES,
  RETRIEVE_STAGES,
  createDeployProgressTracker,
  parseDeployProgressLine,
  parseStageLine,
  stripAnsi,
  stripLeadingSymbols,
};
