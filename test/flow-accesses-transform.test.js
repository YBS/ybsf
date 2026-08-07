const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const permissionSetsTransform = require("../src/transforms/permission-sets");
const profilesTransform = require("../src/transforms/profiles");

function writeMetadataFile(forceAppDir, directoryName, fileName, xml) {
  const metadataDir = path.join(forceAppDir, "main", "default", directoryName);
  fs.mkdirSync(metadataDir, { recursive: true });
  const filePath = path.join(metadataDir, fileName);
  fs.writeFileSync(filePath, xml, "utf8");
  return filePath;
}

function buildFlowAccessXml(rootName) {
  return [
    `<${rootName} xmlns="http://soap.sforce.com/2006/04/metadata">`,
    "    <flowAccesses>",
    "        <enabled>false</enabled>",
    "        <flow>Disabled_Flow</flow>",
    "    </flowAccesses>",
    "    <flowAccesses>",
    "        <enabled>true</enabled>",
    "        <flow>Enabled_Flow</flow>",
    "    </flowAccesses>",
    "    <flowAccesses>",
    "        <enabled>False</enabled>",
    "        <flow>Unexpected_Value_Flow</flow>",
    "    </flowAccesses>",
    "    <flowAccesses>",
    "        <flow>Missing_Enabled_Flow</flow>",
    "    </flowAccesses>",
    `</${rootName}>`,
    "",
  ].join("\n");
}

function buildConfig(optionalProcessing = {}) {
  return {
    processingRules: {
      excludeStandardFields: [],
      optionalProcessing,
    },
  };
}

test("profiles transform removes disabled flow accesses by default and is idempotent", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-profile-flow-accesses-"));
  try {
    const filePath = writeMetadataFile(
      tempDir,
      "profiles",
      "Test.profile-meta.xml",
      buildFlowAccessXml("Profile")
    );
    const args = {
      config: buildConfig(),
      manifestMembersByType: new Map([
        ["Profile", ["Test"]],
        ["Flow", ["*"]],
      ]),
      forceAppDir: tempDir,
    };

    const firstSummary = await profilesTransform.run(args);
    const firstOutput = fs.readFileSync(filePath, "utf8");
    assert.equal(firstSummary.removedEntries, 1);
    assert.doesNotMatch(firstOutput, /Disabled_Flow/);
    assert.match(firstOutput, /Enabled_Flow/);
    assert.match(firstOutput, /Unexpected_Value_Flow/);
    assert.match(firstOutput, /Missing_Enabled_Flow/);

    const secondSummary = await profilesTransform.run(args);
    assert.equal(secondSummary.changedFiles, 0);
    assert.equal(secondSummary.removedEntries, 0);
    assert.equal(fs.readFileSync(filePath, "utf8"), firstOutput);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("permission sets transform removes disabled flow accesses by default", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-permission-set-flow-accesses-"));
  try {
    const filePath = writeMetadataFile(
      tempDir,
      "permissionsets",
      "Test.permissionset-meta.xml",
      buildFlowAccessXml("PermissionSet")
    );

    const summary = await permissionSetsTransform.run({
      config: buildConfig(),
      manifestMembersByType: new Map([["PermissionSet", ["Test"]]]),
      forceAppDir: tempDir,
    });

    const output = fs.readFileSync(filePath, "utf8");
    assert.equal(summary.removedEntries, 1);
    assert.doesNotMatch(output, /Disabled_Flow/);
    assert.match(output, /Enabled_Flow/);
    assert.match(output, /Unexpected_Value_Flow/);
    assert.match(output, /Missing_Enabled_Flow/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("flow access cleanup can be disabled explicitly", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-profile-flow-accesses-opt-out-"));
  try {
    const originalXml = buildFlowAccessXml("Profile");
    const filePath = writeMetadataFile(
      tempDir,
      "profiles",
      "Test.profile-meta.xml",
      originalXml
    );

    const summary = await profilesTransform.run({
      config: buildConfig({ removeDisabledFlowAccesses: false }),
      manifestMembersByType: new Map([
        ["Profile", ["Test"]],
        ["Flow", ["*"]],
      ]),
      forceAppDir: tempDir,
    });

    assert.equal(summary.removedEntries, 0);
    assert.equal(summary.changedFiles, 0);
    assert.equal(fs.readFileSync(filePath, "utf8"), originalXml);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
