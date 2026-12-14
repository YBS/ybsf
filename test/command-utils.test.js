const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildSfChildEnv,
  buildSfCommandSpec,
  getSfCommand,
  formatSfCommandError,
} = require("../src/commands/helpers/command-utils");

test("getSfCommand uses sf across platforms", () => {
  assert.equal(getSfCommand("win32"), "sf");
  assert.equal(getSfCommand("darwin"), "sf");
  assert.equal(getSfCommand("linux"), "sf");
});

test("buildSfCommandSpec uses direct sf launch on non-Windows", () => {
  assert.deepEqual(buildSfCommandSpec(["org", "list"], "darwin", {}), {
    command: "sf",
    args: ["org", "list"],
    options: {
      env: { COLUMNS: "200", LINES: "50", CI: "true" },
    },
    sfCommand: "sf",
  });
});

test("buildSfCommandSpec uses cmd.exe wrapping on Windows", () => {
  assert.deepEqual(buildSfCommandSpec(["org", "display", "--target-org", "My Org"], "win32", {
    ComSpec: "C:\\\\Windows\\\\System32\\\\cmd.exe",
  }), {
    command: "C:\\\\Windows\\\\System32\\\\cmd.exe",
    args: ["/d", "/s", "/c", 'sf "org" "display" "--target-org" "My Org"'],
    options: {
      windowsVerbatimArguments: true,
      env: {
        ComSpec: "C:\\\\Windows\\\\System32\\\\cmd.exe",
        COLUMNS: "200",
        LINES: "50",
        CI: "true",
      },
    },
    sfCommand: "sf",
  });
});

test("buildSfChildEnv sets terminal size and CI mode for sf children", () => {
  const env = buildSfChildEnv({ PATH: "/usr/bin", HOME: "/Users/me" });
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.HOME, "/Users/me");
  assert.equal(env.COLUMNS, "200");
  assert.equal(env.LINES, "50");
  assert.equal(env.CI, "true");
});

test("buildSfChildEnv keeps values the user already set", () => {
  const env = buildSfChildEnv({ COLUMNS: "120", LINES: "40", CI: "false" });
  assert.equal(env.COLUMNS, "120");
  assert.equal(env.LINES, "40");
  assert.equal(env.CI, "false");
});

test("buildSfChildEnv does not modify the environment it is given", () => {
  const original = { PATH: "/usr/bin" };
  buildSfChildEnv(original);
  assert.deepEqual(original, { PATH: "/usr/bin" });
});

test("formatSfCommandError gives actionable ENOENT guidance", () => {
  const message = formatSfCommandError({ code: "ENOENT", message: "spawn sf ENOENT" }, "sf");
  assert.match(message, /sf command failed \(ENOENT\)/);
  assert.match(message, /\bsf\b/);
  assert.match(message, /available on PATH/);
});
