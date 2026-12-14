# `validate-deploy`

Use `validate-deploy` for a check-only deployment using the committed manifest. It runs the same deploy preparation as `deploy`, including destructive-change detection and test option handling, but sends the deploy as a validation run.

## Command
```bash
ybsf validate-deploy --config ybsf-metadata-config.json --target-org <org-alias> [--apply-destructive] [--skip-destructive] [--test-level <level>] [--tests <comma-separated-test-names>]
```

For full command help, run `ybsf validate-deploy --help` or `ybsf help validate-deploy`.

## What It Does
- confirms the target org details before running
- uses committed `manifest/package.xml` as the deploy manifest
- computes destructive candidates by comparing committed scope to target-org scope
- runs a check-only deploy with `--ignore-conflicts`

## Common Uses
Validate with Salesforce default test behavior:
```bash
ybsf validate-deploy --target-org <org-alias>
```

Validate and include destructive changes automatically:
```bash
ybsf validate-deploy --target-org <org-alias> --apply-destructive
```

Validate while skipping destructive candidate generation entirely:
```bash
ybsf validate-deploy --target-org <org-alias> --skip-destructive
```

Validate with specified tests:
```bash
ybsf validate-deploy --target-org <org-alias> --test-level RunSpecifiedTests --tests AccountTriggerTest,OpportunityServiceTest
```

## Test Options
- Valid `--test-level` values:
  - `NoTestRun`
  - `RunSpecifiedTests`
  - `RunLocalTests`
  - `RunAllTestsInOrg`
  - `RunRelevantTests`
- `--tests` can only be used with `--test-level RunSpecifiedTests`
- `--test-level RunSpecifiedTests` requires `--tests`

## Destructive Behavior
- interactive terminal:
  - `ybsf` first prints the generated `destructiveChanges.xml` contents
  - then you are prompted to include destructive changes unless `--apply-destructive` is already set
- non-interactive terminal:
  - destructive changes are skipped unless `--apply-destructive` is set
- `--skip-destructive` skips destructive candidate generation entirely, so no target-org manifest or `destructiveChanges.xml` is produced for the run
- if `--skip-destructive` and `--apply-destructive` are both set, `--skip-destructive` wins

## Progress Output
While Salesforce CLI works, `ybsf` prints the current stage as it starts (`Preparing`, `Waiting for the org to respond`, `Deploying Metadata`, `Running Tests`) and a heartbeat every 15 seconds with the latest counts, for example:

```text
[validate-deploy] validate: Deploying Metadata | Components: 2174/3859 (56%) (2 minutes 0 seconds)
[validate-deploy] validate: Running Tests | Successful: 12/40 (30%) | Failed: 1/40 (3%) (4 minutes 15 seconds)
```

`ybsf` runs every `sf` command with `CI=true` (plain line output that works through a pipe) and `COLUMNS`/`LINES` set (avoids a Salesforce CLI 2.16x file-handle leak when a terminal is attached). Values you already set in your environment are kept.

If Salesforce CLI exits before the validation finishes, for example after a crash, `ybsf` says so, keeps polling `sf project deploy report` until the org finishes, and then prints the normal end-of-run summary. If the org reports success, the run succeeds with a warning that source tracking may not have been updated.

## End-Of-Run Status Summary
After validation finishes, `ybsf` calls `sf project deploy report --job-id <deploy-id> --target-org <org-alias> --json` and prints a structured summary.

That summary includes:
- final validation status on its own highlighted line
- deploy id
- component counts
- test counts
- warnings, if any, including code coverage warnings by class name
- component failures or test failures, if any; when neither exists, the failure summary lists the coverage warnings that caused it
- aggregate Apex coverage when coverage data is returned

## `--debug` Troubleshooting
Add `--debug` to preserve both the preflight target-org lookup artifacts and the deploy preparation artifacts under `tmp/`.

`--debug` is not required to see the destructive manifest contents or the final validation report summary in the console. It is only needed when you want to inspect the artifact files on disk afterward.

Example:
```bash
ybsf validate-deploy --target-org <org-alias> --apply-destructive --debug
```

Typical run directories:
```text
tmp/
├── ybsf-validate-deploy-preflight-2026-03-10T14-40-01-120Z/
│   ├── validate-target-org-display.cmd.txt
│   ├── validate-target-org-display.stdout.txt
│   ├── validate-target-org-organization.cmd.txt
│   └── ...
└── ybsf-deploy-2026-03-10T14-40-02-448Z/
    ├── deploy-prepare-debug.json
    ├── target-org-manifest/package.xml
    ├── destructiveChanges.xml
    ├── project-validate-deploy.cmd.txt
    ├── project-validate-deploy.stdout.txt
    ├── project-validate-deploy.stderr.txt
    └── project-validate-deploy.status.json
```

Useful files to inspect:
- preflight `validate-target-org-*` artifacts: the org detail lookups shown before confirmation
- `deploy-prepare-debug.json`: destructive diff inputs and counts
- `project-validate-deploy.*`: exact Salesforce CLI validation command and output

## Related Docs
- Deploy process: [deploy-process.md](deploy-process.md)
- Destructive preview: [destructive-preview.md](destructive-preview.md)
- Technical spec: [specs/runtime-command-spec.md](specs/runtime-command-spec.md)
