const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  OPTIONAL_PROCESSING_DEFAULTS,
  resolveOptionalProcessing,
} = require("../src/config/optional-processing");
const { validateConfigSchema } = require("../src/config/schema-validate");
const { validateConfigSemantics } = require("../src/config/semantic-validate");
const { runNormalizeConfig } = require("../src/commands/normalize-config");

function buildConfig(optionalProcessing = {}) {
  return {
    version: 1,
    apiVersion: "66.0",
    metadataTypes: [],
    packageRules: {
      includeManagedPackages: false,
      includeUnlockedPackages: false,
      namespaces: [],
    },
    processingRules: {
      userPermissionsPolicy: { mode: "all", members: [] },
      excludeStandardFields: [],
      includePseudoObjects: [],
      optionalProcessing,
    },
  };
}

test("removeDisabledFlowAccesses defaults to true and supports explicit opt-out", () => {
  assert.equal(OPTIONAL_PROCESSING_DEFAULTS.removeDisabledFlowAccesses, true);
  assert.equal(resolveOptionalProcessing(buildConfig()).removeDisabledFlowAccesses, true);
  assert.equal(
    resolveOptionalProcessing(buildConfig({ removeDisabledFlowAccesses: false }))
      .removeDisabledFlowAccesses,
    false
  );
});

test("config validation defaults and validates removeDisabledFlowAccesses", () => {
  const defaultedConfig = buildConfig();
  validateConfigSchema(defaultedConfig);
  validateConfigSemantics(defaultedConfig);
  assert.equal(defaultedConfig.processingRules.optionalProcessing.removeDisabledFlowAccesses, true);

  const invalidConfig = buildConfig({ removeDisabledFlowAccesses: "true" });
  assert.throws(
    () => validateConfigSemantics(invalidConfig),
    /processingRules\.optionalProcessing\.removeDisabledFlowAccesses must be boolean/
  );
});

test("normalize-config writes removeDisabledFlowAccesses in canonical order", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ybsf-optional-processing-"));
  try {
    const configPath = path.join(tempDir, "ybsf-metadata-config.json");
    fs.writeFileSync(configPath, `${JSON.stringify(buildConfig(), null, 2)}\n`, "utf8");

    await runNormalizeConfig({ configPath });

    const normalized = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const optionalProcessing = normalized.processingRules.optionalProcessing;
    assert.equal(optionalProcessing.removeDisabledFlowAccesses, true);
    assert.deepEqual(Object.keys(optionalProcessing).slice(0, 3), [
      "removeSiteUserDomains",
      "removeProfileInactiveComponents",
      "removeDisabledFlowAccesses",
    ]);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
