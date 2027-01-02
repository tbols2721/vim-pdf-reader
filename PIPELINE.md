# Vim PDF Reader: pipeline and maintenance runbook

This is the repository-specific build, test, security, release and deployment contract. User-facing installation and operation remain in [README.md](README.md); maintenance behavior is governed by [AGENTS.md](AGENTS.md).

**Verified configuration snapshot:** January 1, 2027; default branch main; source commit [da6d8228e00c](https://github.com/tbols2721/vim-pdf-reader/tree/da6d8228e00cd1125ef0c143c4cadba794cd8d3c). These instructions describe the checked workflow and scripts, not a claim that every platform, extension interaction or external service was tested by this documentation change. If the workflow differs after this snapshot, the current committed workflow takes precedence and this runbook must be reviewed.

## Architecture and delivery boundary

The root [manifest.json](manifest.json) is the prebuilt Manifest V3 extension for Chrome 130+. background.js routes the toolbar/context menu actions, routes.js and links.js handle viewer/shortcut routing, reader.html/reader.mjs with navigation.mjs and search.mjs implement the local PDF.js canvas/text-layer reader. google.js and core.js apply keyboard/display controls on the declared Google viewer pages; drive.mjs and drive-drop.js govern optional Drive upload assistance, not service-side upload authority. The runtime allowlist is maintained in [scripts/contents.mjs](scripts/contents.mjs). vendor/ contains the pinned PDF.js runtime, worker, font/cmap/WASM assets and licenses. No development node_modules directory is shipped.

Local PDFs stay on device, and a reader does not execute embedded scripts or save PDF contents/passwords. Public URL viewing sends a user-selected URL to Google for retrieval; do not submit sensitive or credential-bearing links. Optional host permissions and Drive/Google controls are explicit user choices, not an authorization to test real accounts. Store only the existing device-local settings and opt-in saved reading position. Treat PDFs, site links and DOM content as untrusted. Keep CSP and permission declarations narrow; preserve PDF.js notices.

## GitHub Actions

[Browser verification](.github/workflows/browser.yml) triggers on pull_request and pushes to main. It is not a tag-driven pipeline and has no manual dispatch in the checked definition.

| Job | Runner / timeout | Operations |
| --- | --- | --- |
| verify | ubuntu-24.04 / 15 min | Full history checkout, Node 24, locked installation without lifecycle scripts, full advisory audit, redacted secret scan and SARIF self-test. Regenerate vendor from the installed audited PDF.js and require no diff/untracked vendor file. npm run verify runs tests, builds ZIP, validates it and reruns packaged tests. Require committed downloads/ to match regenerated files; PR ZIP change must have a changed manifest version. Install Chromium, run actual browser test against package and fresh git archive source. |
| CodeQL source analysis | ubuntu-24.04 / 30 min | Full scoped JS/TS analysis, strict SARIF security gate. |
| release | ubuntu-24.04 / 5 min | Current owner main push only, verified jobs, serialized release with contents:write and current-main SHA check. Verify committed ZIP checksum; compare existing release ZIP and sidecar exactly, or create new verified tag and release when absent. |

## Developer commands

Use Node 24+, npm, Git, jq, Python 3 for canonical release checks and optional practice PDF generation (ReportLab). Browser test runner uses playwright-core Chromium. Start in a separate checkout.

~~~sh
npm ci --ignore-scripts
npm audit --audit-level=high --registry=https://registry.npmjs.org
node scripts/vendor.mjs node_modules/pdfjs-dist
git diff --exit-code -- vendor/
python3 -B scripts/changelog.py --check
npm run verify
python3 -B tests/changelog_test.py
python3 -B tests/publish_release_test.py
npx playwright-core install chromium
npm run test:browser
npm run test:browser -- --source
~~~

npm run verify executes tests/*.test.cjs, package and check:zip. Unit/DOM/PDF tests use bundled and generated PDFs, real canvas, synthetic browser layout and Chrome/Google viewer APIs; source and package consistency checks extract ZIP and rerun tests. The browser check uses a disposable profile with a generated local three-page PDF, native text search, keyboard navigation and highlight ranges. Test clean root, not a stale dist folder. CHROMIUM_PATH can point at a compatible browser. Real signed-in Google Docs/Drive behavior, browser-specific changes and a user's private PDF are outside these automations. [docs/CHECKS.md](docs/CHECKS.md) is the manual checklist.

## Runtime packaging and version management

[scripts/package.mjs](scripts/package.mjs) uses deterministic ordered path names, a fixed timestamp and fflate to generate tracked downloads/vim-pdf-reader.zip and downloads/vim-pdf-reader.zip.sha256. The allowlist includes root runtime JS/MJS/CSS/HTML, practice.pdf, icons, exact approved vendor assets and notices. It asserts packaged byte equality. [scripts/check-zip.mjs](scripts/check-zip.mjs) checks SHA-256, membership and source bytes and reruns packaged extension tests. Unknown icon/vendor entries fail the allowlist. PIPELINE.md is intentionally not a runtime asset.

Update the single changelog.json ledger for each version. Run python3 -B scripts/changelog.py --sync-doc, then python3 -B scripts/changelog.py --render to regenerate CHANGELOG.md and the offline What’s new page before packaging. Validate exact source/package bytes and release note generation. Dates distinguish reviewed source notes from historical publications.

When runtime bytes change, keep manifest/package/lock versions aligned and increase the version, update the tracked ZIP and sidecar with the provided scripts, verify the exact diff and run both packaged and source browser checks. Changing a vendor version requires checking its actual lockfile, runtime file and notice. A documentation-only change outside the allowlist does not require a release version change.

On main the publisher reads version from the manifest, requires X.Y.Z, checks the tracked sidecar, checks main SHA and refuses an orphan existing tag. If the release exists the exact ZIP and sidecar must match the committed bytes; it succeeds without writing anything. If absent only a new tag and draft release can be created at the tested commit. The publisher pins the numeric release ID, exact tag target, asset IDs, sizes and SHA-256, canonical body, and complete downloaded ZIP and checksum bytes before promoting the verified draft and reading the published state back. Mismatched or incomplete drafts stop for review. A pre-existing mismatched package requires a new version and validation, not asset replacement.
## Security gates and scope

- The workflow has read-only repository contents permission by default. Checkout does not retain credentials in Git configuration. External Actions are pinned to complete commit SHAs, not floating tags. Only explicitly scoped publisher jobs receive write permission when publication is required.
- The tracked snapshot scanner is [secret-scan.sh](.github/ci/secret-scan.sh). It builds a clean Git archive of HEAD and downloads Gitleaks 8.30.1 over HTTPS, validates the pinned SHA-256 checksum before running the binary, uses built-in rules and an empty ignore file, ignores inline allow comments, and fully redacts findings. It scans the checked-in snapshot, not Git history, a developer's untracked files, the installed extension/manual or browser storage. Treat a scanner error as a failed check, not a clean bill of health.
- npm audit --audit-level=high covers all locked dependencies including the source package for bundled PDF.js. CI regenerates vendor/ and requires the exact audited checked-in bytes and no unexpected files. High/critical findings block.
- The static job runs CodeQL security-extended on first-party JavaScript/TypeScript, excluding vendor, tests, fixtures, downloads and node_modules, with diff-informed queries disabled so the configured scope is analyzed, not merely the pull-request diff. SARIF stays local to the runner; normal CodeQL publication/database upload is disabled. A checked parser rejects security severity of at least 7, error-level findings or invalid/incomplete analysis. A synthetic policy self-test guards that parser. This is source-analysis evidence, not proof of absence of vulnerabilities.

No custom repository secret is referenced. The release step uses only the built-in github.token; ordinary browser tests never authenticate to Google or retrieve real PDFs.

### Secrets and least privilege

Use GitHub's short-lived Actions token only in the workflow steps which need it. A shell's GH_TOKEN variable names that token; never print it, copy it to a log, pass it as a URL credential, or commit it. Do not add PATs or broad secrets as a workaround. Never query secret values in diagnostics. Rotate/revoke a credential if it was exposed; deleting a tracked file is not enough to remove its history. Report security findings privately using safe redacted evidence.

For local use, keep credentials and personal content out of Git and disposable test profiles. PRs, source scans and browser/manual tests must not need live production accounts or private files. Repository rules and secret availability can be checked by authorized maintainers without disclosing secret values.
## Main branch and change control

The effective GitHub branch rules queried on January 1, 2027 require the following GitHub Actions contexts on main, with strict up-to-date status checking: **verify**, **CodeQL source analysis**. The rules also block branch deletion and non-fast-forward changes. The rules require a pull request and resolved review threads; the required approval count reported by the rules is zero. An independent maintainer review is still the project practice, not a claim of a platform-enforced human approval count.

- Begin from the latest main in a separate branch. Read the relevant source and existing documentation before changing anything.
- Open a pull request to main. Verify the candidate head SHA, changed paths and exact Actions results. Do not use a successful run from a different SHA. If main advances, bring the PR up to date and validate again. A skipped release job on a pull request is expected; a skipped or missing required test or security job is not.
- Correct the underlying failure rather than disabling checks, suppressing new findings, using administrative override, or force-pushing. Merge only after the actual required checks and independent review. Check the resulting main build separately.
- GitHub rules may evolve. The workflow and current effective rules are the source of truth; do not assume an old check is still required or add bypass rules because a release is blocked.
## End-user deployment and verification

The stable unpacked extension location is the same checkout folder containing the root manifest.json. Keep the absolute path and Chrome profile unchanged so the extension ID and local settings stay associated with the installation.

1. Clone once or extract an official ZIP into a permanent location. Open chrome://extensions, enable Developer mode and choose Load unpacked (or drag the folder where the browser supports it).
2. For an existing checkout, inspect git status, run git pull --ff-only in that folder and click Reload on the existing extension card. Do not move the directory, remove the extension, copy over its state or install a second folder to update it.
3. Refresh or reopen the target pages/reader tabs as appropriate. Exercise the main entry point on a harmless local/synthetic example, then confirm saved settings persist.
4. Use the bundled practice.pdf or synthetic harmless local PDF to check text selection, search, page navigation, marks and color modes. Browser permissions may need explicit local authorization; avoid private PDFs or signed-in Google sessions.
5. [GitHub releases](https://github.com/tbols2721/vim-pdf-reader/releases) contain versioned downloadable assets. A GitHub release is not a Chrome Web Store deployment; no such store publication occurs in this pipeline. 

If a manual test uses a real account or private file, obtain separate permission. Do not use a user's browser profile for CI. The tested clean checkout is the supported update artifact, not an arbitrary partially rebuilt developer tree.
## Failure handling and operational evidence

- If downloads/ differs after npm run verify, inspect and regenerate from the exact source/lockfile; do not hand-edit the checksum.
- If a PDF has no text layer, a lack of search matches is expected; no OCR is provided by this reader.
- If Google viewer selectors drift, use the local viewer while testing the changed selectors on safe mocks. Do not work around host permission prompts.
- If a published or orphan tag exists with different bytes, stop and inspect. Do not delete or overwrite releases.
- Record the source and candidate SHA, workflow/run URL, job and failing step, relevant redacted logs, actual tool versions and whether the result was a source, packaged, installer or external-account check. Do not record keys or private content. An unrelated passing test is not a substitute for the failed check.
- A docs-only change must not alter runtime assets, manifests, lockfiles, versions or existing release bytes merely to make a check pass. Rebuild in a disposable branch/worktree, inspect the actual diff, and correct the cause. Keep this document outside the install artifact unless deliberately included in a later release with appropriate version review.
