function safeFileSuffix(value) {
  return String(value).replace(/[^A-Za-z0-9._-]+/g, "_");
}

function getSfCommand(platform = process.platform) {
  return "sf";
}

function quoteCmdExeArg(value) {
  const text = String(value || "");
  return `"${text.replace(/"/g, '""').replace(/%/g, "%%")}"`;
}

const SF_CHILD_DEFAULT_COLUMNS = "200";
const SF_CHILD_DEFAULT_LINES = "50";

/**
 * Environment for every Salesforce CLI child process ybsf starts.
 *
 * ybsf always runs `sf` with stdout/stderr piped so it can parse progress and
 * keep run artifacts. Newer Salesforce CLI releases (2.16x, Ink 7) behave badly
 * in that setup:
 *
 * - `COLUMNS`/`LINES`: when stdout is piped, Ink asks the `terminal-size`
 *   package for the width on every render. On macOS/Linux with a controlling
 *   terminal it opens `/dev/tty` each time and never closes it, so `sf` leaks
 *   thousands of file handles and eventually dies mid-deploy with
 *   "kqueue(): Too many open files" / "fetch failed". `terminal-size` returns
 *   early when both variables are set.
 * - `CI`: with stdout piped, Ink 7 prints nothing until the command exits, so
 *   ybsf would see no progress. In CI mode the CLI's multi-stage output writes
 *   plain progress lines instead (available since 2024, so older CLIs too).
 *
 * Values the user already set are left alone.
 */
function buildSfChildEnv(env = process.env) {
  const base = env || {};
  const childEnv = { ...base };
  if (!base.COLUMNS) {
    childEnv.COLUMNS = SF_CHILD_DEFAULT_COLUMNS;
  }
  if (!base.LINES) {
    childEnv.LINES = SF_CHILD_DEFAULT_LINES;
  }
  if (base.CI === undefined) {
    childEnv.CI = "true";
  }
  return childEnv;
}

function buildSfCommandSpec(cmdArgs, platform = process.platform, env = process.env) {
  const sfCommand = getSfCommand(platform);
  const childEnv = buildSfChildEnv(env);
  if (platform === "win32") {
    const command = env && env.ComSpec ? env.ComSpec : "cmd.exe";
    const commandLine = [sfCommand].concat((cmdArgs || []).map((value) => quoteCmdExeArg(value))).join(" ");
    return {
      command,
      args: ["/d", "/s", "/c", commandLine],
      options: {
        windowsVerbatimArguments: true,
        env: childEnv,
      },
      sfCommand,
    };
  }
  return {
    command: sfCommand,
    args: cmdArgs || [],
    options: {
      env: childEnv,
    },
    sfCommand,
  };
}

function formatSfCommandError(err, sfCommand = getSfCommand()) {
  const code = err && err.code ? ` (${err.code})` : "";
  if (err && err.code === "ENOENT") {
    return `sf command failed${code}: unable to launch Salesforce CLI executable "${sfCommand}". Ensure Salesforce CLI is installed and available on PATH.`;
  }
  if (err && err.code === "EINVAL") {
    return `sf command failed${code}: unable to launch Salesforce CLI executable "${sfCommand}" with the current process settings.`;
  }
  const msg = err && err.message ? err.message : "unknown error";
  return `sf command failed${code}: ${msg}`;
}

function formatDuration(ms) {
  const value = Number(ms) || 0;
  if (value > 60_000) {
    const totalSeconds = Math.round(value / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"} ${seconds} second${seconds === 1 ? "" : "s"}`;
  }
  if (value > 1_000) {
    const seconds = Math.round(value / 1000);
    return `${seconds} second${seconds === 1 ? "" : "s"}`;
  }
  return `${Math.round(value)} ms`;
}

module.exports = {
  buildSfChildEnv,
  buildSfCommandSpec,
  formatSfCommandError,
  safeFileSuffix,
  formatDuration,
  getSfCommand,
};
