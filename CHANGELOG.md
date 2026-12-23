# Changelog

All notable changes to this project should be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release process and branching conventions are described in [docs/release-process.md](docs/release-process.md).

## [Unreleased]

## [0.6.0] - 2026-12-22

If your config sets `includeManagedPackages=true`, the next retrieve can add or remove managed package components. Review the regenerated `manifest/package.xml` before you commit.

### Fixed
- Manifest generation now recognizes the package namespace in names that end in an API suffix, such as `ns__Object__c`. Previously `packageRules.namespaces` rules matched no managed objects or fields and missed most layouts, while top-level `mode: "all"` rules let in those components from every managed package in the org.
- Packaged layouts are now retrieved. Salesforce lists them as `Object-Layout Name` but only retrieves `Object-ns__Layout Name`, so `ybsf` now adds the namespace when `includeManagedPackages=true`. Their profile layout assignments are kept as a result.

## [0.5.0] - 2026-12-14

### Fixed
- Deploy and validate-deploy no longer stop partway through Apex tests with Salesforce CLI 2.16x. When run from a terminal, that CLI leaked a `/dev/tty` file handle on every progress redraw until `sf` crashed with `kqueue(): Too many open files` / `MetadataTransferError: ... fetch failed`. `ybsf` now starts every `sf` command with `COLUMNS` and `LINES` set, which avoids the leak.
- Deploy, validate-deploy, and retrieve show live progress again with Salesforce CLI 2.16x, which prints nothing through a pipe until it exits. `ybsf` now runs `sf` with `CI=true`, so progress arrives as plain lines, and reads both the new stage lines and the older output format. No Salesforce CLI version detection is needed.
- If Salesforce CLI exits before a deploy or validation finishes, `ybsf` now says so, keeps polling `sf project deploy report` until the org finishes, and prints the real result instead of stopping.
- The deploy report printed code coverage warnings as `[object Object]`. They now print as `ClassName: message`, and a failure caused only by coverage lists those warnings in the failure summary.
- Retrieve no longer leaves raw, untransformed files without explanation when `sf project retrieve start` fails. If only Salesforce CLI's own source-tracking update failed after a successful retrieve, `ybsf` warns and continues with the transforms and its own tracking reset. Any other failure exits 1 with a message that `force-app` was not post-processed, and the run artifacts are kept even without `--debug`.
- If input ended at the deploy or validate-deploy "Proceed with this target org?" prompt (Ctrl-D, closed pipe), `ybsf` exited silently with code 0. It now treats that as "no", cancels, and exits 1.

### Changed
- Deploy and validate-deploy progress lines now show the current stage (`Deploying Metadata`, `Running Tests`, ...) with component and test counts instead of `Waiting`.
- `ybsf deploy` and `ybsf validate-deploy` share one implementation (`src/deploy/run-deploy-command.js`).

## [0.4.2] - 2026-08-21

### Fixed
- Person Account record type cleanup now compares custom picklists against their canonical `Account.<field>` manifest names, preventing in-scope custom-field `<picklistValues>` blocks from being removed after retrieve.

## [0.4.1] - 2026-08-07

### Security
- Updated the transitive `fast-uri` runtime dependency from 3.1.0 to 3.1.5, resolving five high-severity URI normalization and host-confusion advisories.

## [0.4.0] - 2026-08-07

### Added
- Default-on `processingRules.optionalProcessing.removeDisabledFlowAccesses` cleanup for Profiles and Permission Sets. It removes `<flowAccesses>` entries whose `<enabled>` value is `false` to prevent migration diffs caused by inconsistent Salesforce retrieve behavior; set the option to `false` to opt out.

## [0.3.3] - 2026-06-14

### Fixed
- Retrieve now creates deterministic empty object container stubs when `manifest/package.xml` includes a `Workflow`, `SharingRules`, `AssignmentRules`, or `AutoResponseRules` member but Salesforce CLI retrieve writes no corresponding source file. This keeps manifest-driven deploy validation from failing on standard-object containers that contain only managed-package content.

## [0.3.2] - 2026-05-14

### Fixed
- Profile cleanup now removes out-of-scope `<flowAccesses>` entries when Salesforce retrieve adds access entries for flows excluded from the manifest.

## [0.3.1] - 2026-05-07

### Fixed
- Profile layout assignment cleanup now preserves pseudo-object layouts configured in `processingRules.includePseudoObjects`, such as `CaseClose`, `CaseInteraction`, and `Global`.

## [0.3.0] - 2026-05-06

### Added
- Optional `sortPicklistDependencies` post-retrieve transform for dependent picklist field metadata. When enabled, it sorts picklist `<valueSettings>` by `<valueName>` and repeated `<controllingFieldValue>` entries by value text.

### Fixed
- Profile post-retrieve cleanup now removes out-of-scope `<layoutAssignments>` entries when Salesforce retrieve adds managed-package or otherwise untracked layouts.

## [0.2.0] - 2026-04-30

### Added
- `ybsf retrieve --clean` for opt-in source cleanup with paired Salesforce CLI tracking-state reset.
- `ybsf retrieve` now resets Salesforce CLI source tracking after post-retrieve transforms on sandbox-like orgs so the post-transform state becomes the new tracking baseline. Skipped silently on production-like orgs.
- Sandbox-like org detection from `instanceUrl` (modern `.sandbox.` enhanced domains and legacy `cs<N>.*` instances), used to gate all tracking-related steps.
- Credential redaction (`accessToken`, `refreshToken`, `clientSecret`, `password`) applied to `tmp/ybsf-retrieve-*/` artifact files so `--debug` bundles can be shared safely.

### Changed
- `ybsf retrieve` always passes `--ignore-conflicts` to `sf project retrieve start` so manifest-driven retrieves are never blocked by source-tracking divergence.
- `ybsf retrieve` now clears matching Salesforce CLI tracking-state directories (`.sf/orgs/<id>/` and `.sfdx/orgs/<id>/`) by default on sandbox-like orgs to prevent `isomorphic-git` index corruption across iterative runs. Project-local config in `.sf/config.json` is preserved.
- `--clean` now means "also clear `force-app/`" since tracking-dir cleanup is the default on sandbox-like orgs.
- Production retrieves emit no tracking-related log lines (cleanup, conflict-handling, and reset are all unavailable there).

### Security
- Bump `@xmldom/xmldom` from `0.8.11` to `0.8.13` via `npm audit fix`.

## [0.1.0] - 2026-03-23

Final commit included in this release: [`967ecad`](https://github.com/yellowbricksystems/ybsf/commit/967ecad).

### Added
- Public repository scaffold with runtime CLI code, schema, and public-facing docs.
- `--version` / `-v` / `version` command support in CLI.
- `ybsf validate-deploy --skip-destructive` flag.
- MIT license and baseline repository metadata.
- Windows support: command quoting/verbatim handling and node command-line parameter fixes.
- `generate-manifest` excludes disabled metadata types to speed up org discovery.
- Improved help system: both `ybsf help <command>` and `ybsf <command> --help` are supported.
- Deploy command messaging improvements.
