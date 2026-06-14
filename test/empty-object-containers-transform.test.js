const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const emptyObjectContainers = require("../src/transforms/empty-object-containers");

function containerPath(rootDir, relativeDir, objectName, suffix) {
  return path.join(rootDir, "main", "default", relativeDir, `${objectName}${suffix}`);
}

test("empty object containers transform creates deterministic stubs for missing container members", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-empty-object-containers-"));
  try {
    const summary = await emptyObjectContainers.run({
      manifestMembersByType: new Map([
        ["Workflow", ["Opportunity"]],
        ["SharingRules", ["Account"]],
        ["AssignmentRules", ["Lead"]],
        ["AutoResponseRules", ["Case"]],
      ]),
      forceAppDir: tempDir,
    });

    for (const typeInfo of emptyObjectContainers.EMPTY_CONTAINER_TYPES) {
      const objectNameByType = {
        Workflow: "Opportunity",
        SharingRules: "Account",
        AssignmentRules: "Lead",
        AutoResponseRules: "Case",
      };
      const objectName = objectNameByType[typeInfo.typeName];
      const filePath = containerPath(tempDir, typeInfo.relativeDir, objectName, typeInfo.suffix);
      assert.equal(
        fs.readFileSync(filePath, "utf8"),
        emptyObjectContainers.EMPTY_CONTAINER_XML_BY_TYPE[typeInfo.typeName]
      );
    }
    assert.equal(summary.scannedFiles, 4);
    assert.equal(summary.writtenFiles, 4);
    assert.equal(summary.changedFiles, 4);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("empty object containers transform leaves existing container files unchanged", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-empty-object-containers-"));
  const existingXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Workflow xmlns="http://soap.sforce.com/2006/04/metadata">',
    "    <rules>",
    "        <fullName>Existing</fullName>",
    "    </rules>",
    "</Workflow>",
    "",
  ].join("\n");
  try {
    const filePath = containerPath(tempDir, "workflows", "Contact", ".workflow-meta.xml");
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, existingXml, "utf8");

    const summary = await emptyObjectContainers.run({
      manifestMembersByType: new Map([["Workflow", ["Contact"]]]),
      forceAppDir: tempDir,
    });

    assert.equal(fs.readFileSync(filePath, "utf8"), existingXml);
    assert.equal(summary.scannedFiles, 1);
    assert.equal(summary.writtenFiles, 0);
    assert.equal(summary.changedFiles, 0);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("empty object containers transform is idempotent", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-empty-object-containers-"));
  try {
    const args = {
      manifestMembersByType: new Map([["Workflow", ["Opportunity"]]]),
      forceAppDir: tempDir,
    };

    await emptyObjectContainers.run(args);
    const secondSummary = await emptyObjectContainers.run(args);
    const filePath = containerPath(tempDir, "workflows", "Opportunity", ".workflow-meta.xml");

    assert.equal(
      fs.readFileSync(filePath, "utf8"),
      emptyObjectContainers.EMPTY_CONTAINER_XML_BY_TYPE.Workflow
    );
    assert.equal(secondSummary.scannedFiles, 1);
    assert.equal(secondSummary.writtenFiles, 0);
    assert.equal(secondSummary.changedFiles, 0);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("empty object containers transform skips unsupported container types", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-empty-object-containers-"));
  try {
    const summary = await emptyObjectContainers.run({
      manifestMembersByType: new Map([
        ["CustomObject", ["Opportunity"]],
        ["MatchingRule", ["Account.Example"]],
        ["EscalationRules", ["Case"]],
      ]),
      forceAppDir: tempDir,
    });

    assert.equal(fs.existsSync(containerPath(tempDir, "workflows", "Opportunity", ".workflow-meta.xml")), false);
    assert.equal(summary.skipped, true);
    assert.equal(summary.scannedFiles, 0);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
