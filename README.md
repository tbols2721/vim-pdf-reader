# Vim PDF Reader

[**Download Vim PDF Reader 1.1.1 for Chrome**](https://github.com/tbols2721/vim-pdf-reader/raw/refs/heads/main/downloads/vim-pdf-reader.zip) · [SHA-256](downloads/vim-pdf-reader.zip.sha256) · [Keyboard shortcuts](#keyboard-shortcuts)

Use the same Vim keys to read public PDFs in Google Docs Viewer, private PDFs in Google Drive, and local PDFs offline. Drag a PDF onto the reader to start. No build step, API key, or separate Vim extension is required.

![Reading modes and the 15 Electric ink colors](docs/colors.svg)

## Install

1. Download the [ready-to-load ZIP](https://github.com/tbols2721/vim-pdf-reader/raw/refs/heads/main/downloads/vim-pdf-reader.zip).
2. Open `chrome://extensions` on a desktop with Chrome 130 or later. Turn on **Developer mode**.
3. Drop the ZIP onto the page. If Chrome does not accept it, unzip the file into a permanent folder, select **Load unpacked**, and choose the folder that contains `manifest.json`.
4. Pin **Vim PDF Reader** in Chrome’s Extensions menu. Reload any Google PDF tabs that were already open.

### Git checkout (recommended for updates)

```sh
git clone https://github.com/tbols2721/vim-pdf-reader.git
```

Open `chrome://extensions`, enable Developer mode, then drag the **vim-pdf-reader** folder onto the page (or choose **Load unpacked** and select that folder). Select the repository root containing `manifest.json`, not `downloads/`. PDF.js and its assets are already tracked. No Node.js, package extraction, or build is required.

For each update, run `git pull --ff-only` from the same checkout, then select **Reload** on the extension card. Refresh open reader/Google PDF tabs. Keep the same absolute folder path to retain the unpacked extension ID and its local stored settings. Installing a different folder or ZIP can create a separate extension ID; do not remove the old installation until you have accounted for saved settings.

The pipeline tests both the clean checkout and the packaged extension, verifies the committed ZIP and SHA-256, and publishes a [versioned GitHub release](https://github.com/tbols2721/vim-pdf-reader/releases) after a version bump on main. Existing release assets are not replaced. Chrome manages keyboard conflicts at `chrome://extensions/shortcuts`. This project is distributed through GitHub.

## Try it in one minute

Press **Alt+Shift+O**, then select **Try a sample**. The extension opens a three-page practice PDF from the install folder. It works offline.

1. Type `ma` to set a mark. Type `3G` to go to page 3. Type `'a` to return.
2. Press `/`, type `orbit`, then press **Enter**. The sample has two matches on page 2 and one on page 3. Use `n` and `N` to check each one. Press **Esc** to finish.
3. On page 3, press `t` to change modes. Press `p` to compare the color swatches to the original.
4. Press `b` to see the document outline and marks. The **Open** button returns to the file picker.

If a shortcut does nothing, use the extension menu to open **Files and settings**. Expand **Shortcuts and saved places** to see which combinations Chrome assigned.

## Open a PDF

| Starting point | Action | Where the file goes |
| --- | --- | --- |
| Public PDF already open in Chrome or Scholar | Click the green **V** or press **Alt+Shift+P**. | Google Docs Viewer opens a separate tab. The original stays open. |
| A link on a web page | Right-click it and select **Open PDF link in Google Viewer**. | Plain PDF links and standard arXiv PDF paths go to Google. Review other links before sending. |
| A copied link | Press **Alt+Shift+O**, paste the address and select **Open in Google**. | Drive links open directly. The Google viewer receives public web links. |
| A PDF on your computer | Press **Alt+Shift+O**. Drop one file onto the reader or select **Choose a PDF**. | The local reader uses bundled PDF.js. It does not upload the file. |
| A local PDF you want in Google Drive | Press **Alt+Shift+O** and select **Drop in Drive**. Check the account and drop the PDF in an empty area of My Drive. | Google Drive stores the file. Double-click it if the upload helper cannot open it automatically. |
| A file already in Google Drive | Double-click the PDF. If needed, click the page to give it keyboard focus. | The original PDF stays in Drive. |

Try the [public NVIDIA DGX Spark guide](https://docs.nvidia.com/dgx/dgx-spark/dgx-spark.pdf) or its [Google Viewer link](https://docs.google.com/gview?url=https%3A%2F%2Fdocs.nvidia.com%2Fdgx%2Fdgx-spark%2Fdgx-spark.pdf). In Google’s viewer, use **Save to Drive** if you want a copy there. Opening a public URL in the viewer does not save it to your Drive automatically.

Links such as `paper.pdf#page=110` retain the page number for the extension to read after Google loads the viewer. Google receives the source URL without the fragment. The extension also recognizes standard arXiv links such as `https://arxiv.org/pdf/1706.03762`. If a site hides the PDF address, use the context menu on the original link or download and drop the file.

Google’s PDF viewer preserves the page layout. **Open with → Google Docs** is a separate text conversion that can change tables, columns and footnotes. The extension leaves the document in PDF format.

### One-click links on trusted public sites

On the source website, press **Alt+Shift+O**. Expand **Automatic PDF links** and select **Enable on this site**. Approve only the host you intend to use. Reload other open tabs on that site.

A normal left click on a same-origin link ending in `.pdf` or a standard arXiv PDF path now uses Google Viewer. A plain `#page=42` fragment is allowed. Modified clicks, downloads, other origins, query strings, other fragments and custom ports keep their normal behavior. Use **Remove** in the same section to turn the feature off. Use the context menu for an individual cross-site link.

## Keyboard shortcuts

Click inside the document if a browser toolbar or the page number has focus. Use **?** for the controls in either reader. In Google’s viewer, the **Vim** button is near the lower right corner.

| Key | Action |
| --- | --- |
| `j` / `k` | Scroll down / up |
| `h` / `l` | Pan left / right when zoomed in |
| `d` / `u` | Scroll half a screen down / up |
| `Space` / `Shift+Space` | Scroll a screen down / up |
| `gg` / `G` | Jump to the start / end |
| `110G` / `110gg` | Jump to physical page 110 |
| `[` / `]` | Previous / next page. Type `3]` to advance three pages |
| `ma` / `'a` | Set a mark / return to it. Use any lowercase letter |
| `''` | Go back to the previous jump. Repeat to toggle between two positions |
| `t` | Cycle Device, Light, Dark, Night, Terminal Reader and Pro Hacker Electric |
| `p` | Toggle original page colors without changing the saved theme |
| `?` | Show controls and keyboard help |

### Local reader shortcuts

| Key | Action |
| --- | --- |
| `b` | Open the document outline, marks and resume setting |
| `+` / `-` / `0` | Zoom in / out / fit width |
| `f` / `F` | Fit a full page / hide or show the toolbar |
| `r` / `R` | Rotate all pages clockwise / counterclockwise |
| `/` or `Ctrl+F` / `Cmd+F` | Search the PDF text layer. Press Enter to search or Shift+Enter to start at the last hit |
| `n` / `N` | Next / previous occurrence, including repeated hits on the same page |
| `o` / `Esc` | Choose a local file / dismiss a panel or cancel a page edit |

The local reader follows internal page links and opens HTTP and HTTPS references in a new tab when you click them. Some PDFs have no outline. Navigation uses the page order in the file, so printed page labels can differ.

### Keep a reading position

Marks normally last until you close the document. In the local reader, press `b` and check **Resume this PDF on this device**. Reopen the same file to restore its position, zoom, page fit, rotation and marks. The extension keeps a PDF.js document identifier and byte length with those settings. A revised PDF may have a different identifier. You must still select the file and enter any required password.

Uncheck the box to remove a single saved place. To clear them all, go to **Open → Shortcuts and saved places → Clear all saved places**. Marks in Google viewers stay in the tab and can reset when Google rebuilds the preview.

Most shortcuts leave text fields, menus and browser key combinations alone. If another keyboard extension moves twice, exclude the Google viewer URLs in that extension.

## Release history

Open **What’s new** from **Shortcuts and saved places** on the start screen or **Keyboard shortcuts** while reading. It opens an offline local tab with the installed version and previous notes. Close the tab to return to your PDF. See [CHANGELOG.md](CHANGELOG.md) for the same notes in the repository.

## Reading modes

**Device** follows the operating system’s light or dark preference. **Light** and **Dark** change the reading surface and controls while preserving the original page. **Night** also inverts the paper and adjusts brightness. Google may keep some of its own menus in the account theme.

**Terminal Reader** maps black print to `#00FF00` on black. **Pro Hacker Electric** starts with `#11C700` on black, electric cyan controls and a navy selection. Pick any of the 15 inks in the second menu. The Electric filter also adjusts colored artwork. PDF pages do not contain the syntax categories used by VS Code.

**Press `p` before interpreting diagrams, color-coded warnings, photographs or charts.** Color modes affect display only. They leave the source PDF unchanged.

## Data and permissions

- The extension runs its viewer controls on the Google Docs Viewer and Google Drive viewer paths listed in [manifest.json](manifest.json). It does not run in the Google Docs editor. It does not need an API key, a separate account, browsing history, cookie access or an external server.
- **Public URLs** are sent to Google for retrieval. Google must be able to fetch the file without your browser session. Never submit confidential URLs. The extension rejects common token parameters, embedded credentials, IP literals and local hostnames. A link can contain confidential data even without these markers.
- **Local PDFs** stay in the reader tab. Opening a file through the picker or dropping it works without granting access to file URLs. Chrome may require **Allow access to file URLs** when invoking the toolbar from a local file tab. Use the picker if Chrome restricts access.
- **Drive** handles uploads and access controls. The optional drop helper asks for the Drive host, observes the dropped filename and looks for a newly visible matching row in the My Drive tab it opens. It cannot read Drive’s internal upload status. If you decline, Google’s normal upload still works. For a duplicate, choose to keep both if you want to preserve the existing file.
- **activeTab** provides the current URL when invoked. **contextMenus** provides the link action. **scripting** registers opt-in site handlers and the Drive drop helper. HTTP and HTTPS host access is optional outside the declared Google viewer paths.
- **storage** keeps the chosen theme, ink, enabled sites and any saved reading positions on the device. A short-lived session entry passes the selected address to the reader and is removed when consumed. The extension does not save PDF data or passwords. Visiting Google, Drive and other sites can create normal browser history entries.

## Limits and checks

Google may decline large, password-protected, expiring or restricted URLs. Use the local reader for those files. Scans need a text layer for search. Short searches find words split by a printed hyphen at a PDF line break (for example, `infer-` followed by `ence`). Search can find both spellings because the PDF does not always distinguish a wrapped word from an intentional compound. Hyphens within a line remain literal. Selected and copied text stays as supplied by the PDF. The local reader displays documents and selectable text. It does not run embedded document scripts, perform OCR, edit files or submit PDF forms. The Google integration depends on the viewer’s page structure. If controls disappear after a Google update, open the PDF locally.

The automated checks use bundled PDF.js and real canvas rendering. They simulate browser layout, Chrome APIs and Google’s viewer structure. They exercise the included sample, generated documents up to 216 pages, password prompts, same-page matches, rotating link targets, saved marks, site permissions and all 15 ink colors. A live installation still needs a check on your Chrome version. The [manual checks](docs/CHECKS.md) use a public guide and a test file.

## Development

Use Node.js 24 or later for development only. Run these commands at the repository root.

```sh
npm ci --ignore-scripts
npm run verify
# Optional actual browser regression for developers
npx playwright-core install chromium
npm run test:browser
npm run test:browser -- --source
```

The verification command runs the source tests, builds the package and checks the ZIP. The package script includes only the runtime allowlist, assets and notices. The ZIP check verifies the digest, compares every packaged file to the source and reruns the tests on a fresh extraction. The browser regression loads the built ZIP or the clean checkout in an isolated Chromium profile, opens a generated three-page PDF, and checks real text search, keyboard navigation and highlight ranges. It does not use a signed-in session or network PDFs. Set `CHROMIUM_PATH` to test a compatible local Chromium executable instead. The practice PDF is included. Only developers rebuilding it need Python and ReportLab for `python3 scripts/demo.py`. To regenerate the palette guide, run `node scripts/palette.mjs`. To update the vendor files, use an unpacked copy of the exact pdfjs-dist version pinned in `scripts/vendor.mjs` and run `node scripts/vendor.mjs /path/to/package`. Review the licenses and run the tests again.

## References

- [Chrome extension installation](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) and [optional permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions), [shortcut assignments](https://developer.chrome.com/docs/extensions/reference/api/commands#method-getAll) and [local storage](https://developer.chrome.com/docs/extensions/reference/api/storage)
- [Google Drive upload behavior](https://support.google.com/drive/answer/2424368?hl=en), [PDF previews](https://support.google.com/drive/answer/2423485?hl=en) and [Google Docs conversion](https://support.google.com/drive/answer/176692?hl=en)
- [Google Scholar PDF Reader](https://chromewebstore.google.com/detail/google-scholar-pdf-reader/dahenjhkoodjbpjheillcadbppiidmhp), [Terminal Reader](https://github.com/tbols2721/terminal-reader) and [Pro Hacker Theme Electric](https://github.com/tbols2721/hacker-theme-vscode)
- Original Vim PDF Reader code: [MIT License](LICENSE). [Mozilla PDF.js](https://mozilla.github.io/pdf.js/) remains under its own [Apache-2.0 license](vendor/LICENSE-PDFJS); see [third-party notices](NOTICE.md).

## Release security checks

Pull requests and pushes to `main` run a redacted Gitleaks scan of the tracked snapshot (not Git history), an npm advisory audit of the full lockfile, and CodeQL analysis of first-party JavaScript. High or critical advisories and high-severity or error-level static findings block publication. CI checks bundled libraries against locked packages. Browser checks still exercise the unpacked extension. Only a successful push on this repository’s current `main` can publish; existing release assets are not replaced.
