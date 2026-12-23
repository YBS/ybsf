const test = require("node:test");
const assert = require("node:assert/strict");

const { buildProjectGenerateManifestArgs } = require("../src/commands/helpers/project-manifest-discovery");
const {
  collectExcludedConfigMetadataTypes,
  getMemberNamespace,
} = require("../src/commands/generate-manifest");

test("buildProjectGenerateManifestArgs adds excluded metadata filter when no positive metadata filter is provided", () => {
  const args = buildProjectGenerateManifestArgs({
    targetOrg: "my-org",
    apiVersion: "61.0",
    outputDir: "/tmp/out",
    excludedMetadataTypes: ["Workflow", "ApexPage", "Workflow"],
  });

  assert.deepEqual(args, [
    "project",
    "generate",
    "manifest",
    "--from-org",
    "my-org",
    "--output-dir",
    "/tmp/out",
    "--api-version",
    "61.0",
    "--type",
    "package",
    "--excluded-metadata",
    "ApexPage",
    "--excluded-metadata",
    "Workflow",
  ]);
});

test("collectExcludedConfigMetadataTypes returns disabled top-level types", () => {
  const config = {
    metadataTypes: [
      { metadataType: "ApexClass", enabled: true },
      { metadataType: "Workflow", enabled: false },
      { metadataType: "Layout", enabled: false },
    ],
  };

  assert.deepEqual(collectExcludedConfigMetadataTypes(config), ["Layout", "Workflow"]);
});

test("getMemberNamespace detects managed namespaces on hyphenated custom object translations", () => {
  assert.equal(getMemberNamespace("CustomObjectTranslation", "ContentVersion-dfsle__de"), "dfsle");
});

test("getMemberNamespace detects managed namespaces on names with an API suffix", () => {
  assert.equal(getMemberNamespace("CustomObject", "bt_base__Form__c"), "bt_base");
  assert.equal(getMemberNamespace("CustomObject", "conference360__Setting__mdt"), "conference360");
  assert.equal(getMemberNamespace("CustomField", "bt_base__Form__c.bt_base__Status__c"), "bt_base");
  assert.equal(getMemberNamespace("CustomField", "bt_base__Form__c.Local_Field__c"), "bt_base");
  assert.equal(getMemberNamespace("CustomField", "Account.bt_stripe__Customer__c"), "bt_stripe");
  assert.equal(getMemberNamespace("Layout", "conference360__Event__c-Event Layout"), "conference360");
  assert.equal(getMemberNamespace("FlexiPage", "simplesms__Textey_ltng_UtilityBar"), "simplesms");
});

test("getMemberNamespace returns null for unmanaged names", () => {
  assert.equal(getMemberNamespace("CustomObject", "Account"), null);
  assert.equal(getMemberNamespace("CustomObject", "My_Object__c"), null);
  assert.equal(getMemberNamespace("CustomObject", "My_Setting__mdt"), null);
  assert.equal(getMemberNamespace("CustomField", "Account.My_Field__c"), null);
  assert.equal(getMemberNamespace("CustomField", "My_Object__c.My_Field__c"), null);
  assert.equal(getMemberNamespace("Layout", "My_Object__c-My Object Layout"), null);
  assert.equal(getMemberNamespace("FlexiPage", "Account_Record_Page"), null);
});
