const test = require("node:test");
const assert = require("node:assert/strict");

const {
  _private: { buildRetrieveFailureMessage, classifyRetrieveFailure, extractSfErrorText, normalizeProgressLine },
} = require("../src/commands/retrieve");

const CI_RETRIEVE_STDOUT = `───── Retrieving Metadata ─────
Stages:
1. Preparing retrieve request
2. Sending request to org
3. Waiting for the org to respond
4. Retrieving Metadata
5. Done

▶ Preparing retrieve request…
✔ Preparing retrieve request (1ms)
▶ Sending request to org…
   Retrieving v66.0 metadata from user@example.com using the v66.0 SOAP API
✔ Sending request to org (459ms)
   Status: Pending
▶ Waiting for the org to respond…
✔ Waiting for the org to respond (0ms)
▶ Retrieving Metadata…
✔ Retrieving Metadata (2m 15s)
   Status: Succeeded
`;

function sfError({ stdout = "", stderr = "", status = 1 }) {
  const error = new Error(stderr.trim() || `sf command failed with status ${status}`);
  error.stdout = stdout;
  error.stderr = stderr;
  error.status = status;
  return error;
}

test("a source-tracking failure after a successful retrieve is recoverable", () => {
  const result = classifyRetrieveFailure(
    sfError({
      stdout: CI_RETRIEVE_STDOUT,
      stderr: "Error (SourceTrackingError): Unable to update source tracking for 3 components.\n",
    })
  );
  assert.equal(result.retrieved, true);
  assert.equal(result.trackingOnly, true);
  assert.equal(result.reason, "Error (SourceTrackingError): Unable to update source tracking for 3 components.");
});

test("other tracking-related error wordings are also recognized", () => {
  for (const stderr of [
    "Error (SharedTrackingError): could not read local source tracking files\n",
    "Error (1): Failed to update SourceMember polling: timed out\n",
    "Error (UnexpectedError): tracking file .sf/orgs/00D/localSourceTracking/index is locked\n",
  ]) {
    assert.equal(classifyRetrieveFailure(sfError({ stdout: CI_RETRIEVE_STDOUT, stderr })).trackingOnly, true, stderr);
  }
});

test("a file conversion failure is never treated as recoverable", () => {
  const result = classifyRetrieveFailure(
    sfError({
      stdout: CI_RETRIEVE_STDOUT,
      stderr:
        "Error (MetadataTransferError): Metadata API request failed: Component conversion failed: EMFILE: too many open files, open '/repo/force-app/main/default/permissionsets/PD.permissionset-meta.xml'\n",
    })
  );
  assert.equal(result.retrieved, true);
  assert.equal(result.writeFailure, true);
  assert.equal(result.trackingOnly, false);
});

test("a failure before the retrieve succeeded is not recoverable", () => {
  const result = classifyRetrieveFailure(
    sfError({
      stdout: "▶ Sending request to org…\n   Status: Pending\n",
      stderr: "Error (MetadataTransferError): Metadata API request failed: fetch failed\n",
    })
  );
  assert.equal(result.retrieved, false);
  assert.equal(result.trackingOnly, false);
});

test("a tracking warning does not hide a different error", () => {
  const result = classifyRetrieveFailure(
    sfError({
      stdout: CI_RETRIEVE_STDOUT,
      stderr: " ›   Warning: source tracking is not enabled for this org\nError (AuthError): session expired\n",
    })
  );
  assert.equal(result.trackingFailure, false);
  assert.equal(result.trackingOnly, false);
  assert.equal(result.reason, "Error (AuthError): session expired");
});

test("a leaked-file-handle crash during tracking is not recoverable", () => {
  const result = classifyRetrieveFailure(
    sfError({
      stdout: CI_RETRIEVE_STDOUT,
      stderr: "(libuv) kqueue(): Too many open files\nError (SourceTrackingError): Unable to update source tracking\n",
    })
  );
  assert.equal(result.trackingOnly, false);
});

test("extractSfErrorText keeps the error block and drops warnings", () => {
  assert.equal(
    extractSfErrorText(" ›   Warning: something\nError (X): first line\nsecond line\n"),
    "Error (X): first line\nsecond line"
  );
  assert.equal(extractSfErrorText(" ›   Warning: something\nplain failure\n"), "plain failure");
});

test("the failure message says force-app was not post-processed", () => {
  const err = sfError({ stderr: "Error (MetadataTransferError): fetch failed\n", status: 10 });
  const message = buildRetrieveFailureMessage({
    err,
    classification: classifyRetrieveFailure(err),
    clean: true,
    forceAppDir: "/repo/force-app",
    runDir: "/repo/tmp/ybsf-retrieve-1",
  });
  assert.match(message, /^Salesforce CLI retrieve failed \(exit code 10\): Error \(MetadataTransferError\): fetch failed/);
  assert.match(message, /\/repo\/force-app was not post-processed/);
  assert.match(message, /--clean was used, the previous force-app contents were removed/);
  assert.match(message, /Do not commit it from this run/);
  assert.match(message, /saved to \/repo\/tmp\/ybsf-retrieve-1/);
});

test("retrieve progress reads CI-mode stage lines", () => {
  const seen = CI_RETRIEVE_STDOUT.split("\n").map(normalizeProgressLine).filter(Boolean);
  assert.deepEqual(seen, [
    "Stage: Preparing retrieve request",
    "Stage: Sending request to org",
    "Status: Pending",
    "Stage: Waiting for the org to respond",
    "Stage: Retrieving Metadata",
    "Status: Succeeded",
  ]);
});
