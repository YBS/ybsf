const { runDeployCommand } = require("../deploy/run-deploy-command");

async function runDeploy(options) {
  return runDeployCommand({ ...options, mode: "deploy" });
}

module.exports = {
  runDeploy,
};
