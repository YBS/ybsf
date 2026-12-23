const test = require("node:test");
const assert = require("node:assert/strict");

const {
  qualifyManagedLayoutMembers,
  unqualifyLayoutMember,
} = require("../src/commands/helpers/managed-layouts");
const { getMemberNamespace } = require("../src/commands/generate-manifest");

const installed = (fullName, namespacePrefix) => ({
  fullName,
  namespacePrefix,
  manageableState: "installed",
});

test("qualifyManagedLayoutMembers adds the namespace to installed layouts", () => {
  const result = qualifyManagedLayoutMembers(
    ["ns__Event__c-Event Layout", "Opportunity-Billing Layout", "Account-Account Layout"],
    [
      installed("ns__Event__c-Event Layout", "ns"),
      installed("Opportunity-Billing Layout", "bt_stripe"),
      { fullName: "Account-Account Layout", manageableState: "unmanaged" },
    ]
  );
  assert.deepEqual(result, [
    "ns__Event__c-ns__Event Layout",
    "Opportunity-bt_stripe__Billing Layout",
    "Account-Account Layout",
  ]);
  assert.equal(getMemberNamespace("Layout", result[1]), "bt_stripe");
});

test("qualifyManagedLayoutMembers leaves local and already qualified layouts alone", () => {
  const members = ["ns__Event__c-My Local Layout", "ns__Event__c-ns__Event Layout", "Lead-Unlisted Layout"];
  assert.deepEqual(
    qualifyManagedLayoutMembers(members, [
      { fullName: members[0], manageableState: "unmanaged" },
      installed(members[1], "ns"),
    ]),
    members
  );
});

test("qualifyManagedLayoutMembers keeps a local layout that shares a packaged name", () => {
  const name = "Opportunity-Billing Layout";
  assert.deepEqual(
    qualifyManagedLayoutMembers([name], [installed(name, "ns"), { fullName: name, manageableState: "unmanaged" }]),
    ["Opportunity-ns__Billing Layout", name]
  );
});

test("unqualifyLayoutMember restores the discovery name", () => {
  assert.equal(unqualifyLayoutMember("ns__Event__c-ns__Event Layout"), "ns__Event__c-Event Layout");
  assert.equal(unqualifyLayoutMember("Account-bt_stripe__Billing Layout"), "Account-Billing Layout");
  assert.equal(unqualifyLayoutMember("Account-Account Layout"), "Account-Account Layout");
});
