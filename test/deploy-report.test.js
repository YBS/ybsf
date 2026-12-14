const test = require("node:test");
const assert = require("node:assert/strict");
const {
  describeDeployReportProgress,
  formatWarning,
  parseDeployIdFromText,
  summarizeDeployReport,
} = require("../src/commands/helpers/deploy-report");

test("parseDeployIdFromText extracts deploy id from streamed output", () => {
  const value = parseDeployIdFromText(`
Status: Failed
Deploy ID: 0AfWF00000CO5MD0A1
Target Org: test@example.com
`);
  assert.equal(value, "0AfWF00000CO5MD0A1");
});

test("summarizeDeployReport includes failures and aggregate coverage", () => {
  const summary = summarizeDeployReport({
    warnings: ["A top-level warning"],
    result: {
      id: "0AfWF00000CO5MD0A1",
      status: "Failed",
      numberComponentsDeployed: 9,
      numberComponentsTotal: 10,
      numberTestsCompleted: 2,
      numberTestsTotal: 2,
      details: {
        componentFailures: [
          {
            componentType: "ContentAsset",
            fullName: "WBD_Logo",
            problem: "Unexpected error",
          },
        ],
        runTestResult: {
          failures: [
            {
              name: "MyClassTest",
              methodName: "testExample",
              message: "Assertion failed",
              lineNumber: 44,
              columnNumber: 1,
            },
          ],
          codeCoverage: [
            { numLocations: 10, numLocationsNotCovered: 2 },
            { numLocations: 20, numLocationsNotCovered: 5 },
          ],
          codeCoverageWarnings: ["Coverage warning"],
          flowCoverageWarnings: [],
        },
      },
    },
  });

  assert.equal(summary.deployId, "0AfWF00000CO5MD0A1");
  assert.equal(summary.coverage.percent, "76.67");
  assert.match(summary.lines.join("\n"), /Component failures \(1\)/);
  assert.match(summary.lines.join("\n"), /Test failures \(1\)/);
  assert.match(summary.lines.join("\n"), /Apex coverage: 76\.67% \(23\/30 locations\)/);
});

test("formatWarning prints coverage warning objects by name and message", () => {
  assert.equal(
    formatWarning({
      id: "01p40000000HFBz",
      message: "Test coverage of selected Apex Class is 0%, at least 75% test coverage is required",
      name: "InvoicenBillingInfoWrapper",
      namespace: null,
    }),
    "InvoicenBillingInfoWrapper: Test coverage of selected Apex Class is 0%, at least 75% test coverage is required"
  );
  assert.equal(formatWarning({ name: "MyClass", namespace: "ns", message: "Low coverage" }), "ns.MyClass: Low coverage");
  assert.equal(formatWarning("plain warning"), "plain warning");
  assert.equal(formatWarning({ message: "Average test coverage across all Apex Classes and Triggers is 46%" }), "Average test coverage across all Apex Classes and Triggers is 46%");
});

test("summarizeDeployReport explains a coverage-only failure", () => {
  const summary = summarizeDeployReport({
    status: 0,
    result: {
      id: "0AfcX00000CGOx7SAH",
      status: "Failed",
      done: true,
      success: false,
      numberComponentsDeployed: 3859,
      numberComponentsTotal: 3859,
      numberTestsCompleted: 2,
      numberTestsTotal: 2,
      details: {
        componentFailures: [],
        runTestResult: {
          failures: [],
          codeCoverageWarnings: [
            { id: "01p0b000000bv31", name: "QuoteConfigurationPDFController", namespace: null, message: "Test coverage of selected Apex Class is 0%, at least 75% test coverage is required" },
          ],
        },
      },
    },
  });
  const text = summary.lines.join("\n");
  assert.doesNotMatch(text, /\[object Object\]/);
  assert.match(text, /QuoteConfigurationPDFController: Test coverage of selected Apex Class is 0%/);
  assert.match(summary.errorMessage, /Coverage warnings \(1\)/);
  assert.match(summary.errorMessage, /QuoteConfigurationPDFController/);
  assert.equal(summary.done, true);
  assert.equal(summary.success, false);
});

test("describeDeployReportProgress summarizes an in-flight deploy", () => {
  assert.equal(
    describeDeployReportProgress({
      result: {
        status: "InProgress",
        numberComponentsDeployed: 3859,
        numberComponentsTotal: 3859,
        numberTestsCompleted: 12,
        numberTestsTotal: 40,
        numberTestErrors: 1,
      },
    }),
    "Status: InProgress | Components: 3859/3859 | Running Tests: 12/40 | Failed: 1/40"
  );
  assert.equal(describeDeployReportProgress({ result: { status: "Pending" } }), "Status: Pending");
});
