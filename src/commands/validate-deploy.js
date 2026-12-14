const { runDeployCommand } = require("../deploy/run-deploy-command");

async function runValidateDeploy(options) {
  return runDeployCommand({ ...options, mode: "validate" });
}

module.exports = {
  runValidateDeploy,
};
