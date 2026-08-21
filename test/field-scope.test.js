const test = require("node:test");
const assert = require("node:assert/strict");

const { normalizeFieldScopeName } = require("../src/transforms/helpers/field-scope");

test("field scope normalization maps activity and PersonAccount fields to manifest names", () => {
  assert.equal(normalizeFieldScopeName("Event.Custom_Field__c"), "Activity.Custom_Field__c");
  assert.equal(normalizeFieldScopeName("Task.Custom_Field__c"), "Activity.Custom_Field__c");
  assert.equal(
    normalizeFieldScopeName("PersonAccount.Default_Payment_Channel__c"),
    "Account.Default_Payment_Channel__c"
  );
  assert.equal(normalizeFieldScopeName("Account.AccountSource"), "Account.AccountSource");
});
