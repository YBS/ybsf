const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEPLOY_STAGES,
  RETRIEVE_STAGES,
  createDeployProgressTracker,
  parseDeployProgressLine,
  parseStageLine,
} = require("../src/sf/sf-progress");

// Captured from `CI=true sf project deploy start --dry-run ... --test-level RunSpecifiedTests`
// (Salesforce CLI 2.161.16, macOS).
const CI_DEPLOY_OUTPUT = `───── Deploying Metadata (dry-run) ─────
Stages:
1. Preparing
2. Waiting for the org to respond
3. Deploying Metadata
4. Running Tests
5. Updating Source Tracking
6. Done

▶ Preparing…
   Deploying (dry-run) v66.0 metadata to user@example.com.ybsdev1 using the v66.0 SOAP API.
   Deploy ID: 0AfcX00000CGQkPSAX
   Target Org: user@example.com.ybsdev1
✔ Preparing (122ms)
▶ Waiting for the org to respond…
✔ Waiting for the org to respond (5.25s)
▶ Deploying Metadata…
   Components: 0/3859 (0%)
   Components: 2174/3859 (56%)
✔ Deploying Metadata (3m 47.02s)
   Components: 3859/3859 (100%)
▶ Running Tests…
   Successful: 1/2 (50%)
   Successful: 2/2 (100%)
✘ Running Tests (5.00s)
◯ Updating Source Tracking - Skipped
◯ Done - Skipped

Status: Failed
Deploy ID: 0AfcX00000CGQkPSAX
Target Org: user@example.com.ybsdev1
`;

// Final Ink frame from the same CLI when CI mode is off (what ybsf saw before).
const INK_FINAL_FRAME = `
 ────────── Deploying Metadata (dry-run) ──────────
 ✔Preparing 164ms
 ✔Waiting for the org to respond 5.38s
 ✔Deploying Metadata 3m 47.02s
   ▸ Components: 3859/3859 (100%)
 ✘ Running Tests 6.26s
   ▸ Successful: 2/2 (100%)
   ▸ Failed: ✘
 ◼Updating Source Tracking
 ◼Done

 Status: Failed
 Deploy ID: 0AfcX00000CGOx7SAH
`;

test("parseStageLine reads CI-mode stage lines on macOS and Windows symbol sets", () => {
  assert.deepEqual(parseStageLine("▶ Running Tests…", DEPLOY_STAGES), { stage: "Running Tests", state: "running" });
  assert.deepEqual(parseStageLine("> Deploying Metadata...", DEPLOY_STAGES), {
    stage: "Deploying Metadata",
    state: "running",
  });
  assert.deepEqual(parseStageLine("√ Deploying Metadata (3m 47.02s)", DEPLOY_STAGES), {
    stage: "Deploying Metadata",
    state: "finished",
    duration: "3m 47.02s",
  });
  assert.deepEqual(parseStageLine("× Running Tests (5.00s)", DEPLOY_STAGES), {
    stage: "Running Tests",
    state: "finished",
    duration: "5.00s",
  });
  assert.deepEqual(parseStageLine("◯ Updating Source Tracking - Skipped", DEPLOY_STAGES), {
    stage: "Updating Source Tracking",
    state: "skipped",
  });
});

test("parseStageLine ignores titles, Ink frames, and messages that mention a stage", () => {
  assert.equal(parseStageLine("───── Deploying Metadata (dry-run) ─────", DEPLOY_STAGES), null);
  assert.equal(parseStageLine(" ✔Preparing 164ms", DEPLOY_STAGES), null);
  assert.equal(parseStageLine("3. Deploying Metadata", DEPLOY_STAGES), null);
  assert.equal(parseStageLine("Deploying (dry-run) v66.0 metadata to x", DEPLOY_STAGES), null);
});

test("parseStageLine prefers the longest stage name", () => {
  assert.deepEqual(parseStageLine("▶ Preparing retrieve request…", RETRIEVE_STAGES), {
    stage: "Preparing retrieve request",
    state: "running",
  });
});

test("parseDeployProgressLine reads both CI lines and Ink frame lines", () => {
  assert.deepEqual(parseDeployProgressLine("   Deploy ID: 0AfcX00000CGQkPSAX"), {
    type: "deployId",
    value: "0AfcX00000CGQkPSAX",
  });
  assert.deepEqual(parseDeployProgressLine("   Components: 2174/3859 (56%)"), {
    type: "components",
    value: "2174/3859 (56%)",
  });
  assert.deepEqual(parseDeployProgressLine("   ▸ Components: 3859/3859 (100%)"), {
    type: "components",
    value: "3859/3859 (100%)",
  });
  assert.deepEqual(parseDeployProgressLine("Successful: 1/2 (50%)"), { type: "successful", value: "1/2 (50%)" });
  assert.deepEqual(parseDeployProgressLine("Failed: 1/2 (50%)"), { type: "failed", value: "1/2 (50%)" });
  assert.equal(parseDeployProgressLine("   ▸ Failed: ✘"), null);
  assert.deepEqual(parseDeployProgressLine(" Status: In Progress"), { type: "status", value: "In Progress" });
  assert.equal(parseDeployProgressLine("Status: ⠋"), null);
  assert.equal(parseDeployProgressLine("Target Org: user@example.com"), null);
});

function runTracker(output) {
  const emitted = [];
  const tracker = createDeployProgressTracker({ label: "deploy", emit: (line) => emitted.push(line) });
  for (const line of output.split("\n")) {
    tracker.handleLine(line);
  }
  return { tracker, emitted };
}

test("deploy tracker reports CI-mode stages as they start and captures the deploy ID early", () => {
  const { tracker, emitted } = runTracker(CI_DEPLOY_OUTPUT);
  assert.equal(tracker.state.deployId, "0AfcX00000CGQkPSAX");
  assert.deepEqual(emitted.slice(0, 4), [
    "deploy: Preparing",
    "deploy: Waiting for the org to respond",
    "deploy: Deploying Metadata",
    "deploy: Running Tests | Components: 3859/3859 (100%)",
  ]);
  assert.equal(emitted[emitted.length - 1], "deploy: Status: Failed | Running Tests | Successful: 2/2 (100%)");
});

test("deploy tracker heartbeat shows the current stage and counts", () => {
  const emitted = [];
  const tracker = createDeployProgressTracker({ label: "validate", emit: (line) => emitted.push(line) });
  tracker.heartbeat("15 seconds");
  tracker.handleLine("▶ Deploying Metadata…");
  tracker.handleLine("   Components: 282/3859 (7%)");
  tracker.heartbeat("1 minute 0 seconds");
  tracker.handleLine("▶ Running Tests…");
  tracker.handleLine("   Successful: 12/40 (30%)");
  tracker.handleLine("   Failed: 1/40 (3%)");
  tracker.heartbeat("2 minutes 15 seconds");
  assert.deepEqual(emitted, [
    "validate: Waiting (15 seconds)",
    "validate: Deploying Metadata",
    "validate: Deploying Metadata | Components: 282/3859 (7%) (1 minute 0 seconds)",
    "validate: Running Tests | Components: 282/3859 (7%)",
    "validate: Running Tests | Successful: 12/40 (30%) | Failed: 1/40 (3%) (2 minutes 15 seconds)",
  ]);
});

test("deploy tracker still understands the older Ink output", () => {
  const { tracker, emitted } = runTracker(INK_FINAL_FRAME);
  assert.equal(tracker.state.deployId, "0AfcX00000CGOx7SAH");
  assert.deepEqual(emitted, ["deploy: Status: Failed | Running Tests: 2/2 (100%)"]);
});
