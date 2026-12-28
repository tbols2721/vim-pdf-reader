# Release checks

## Run the automated tests

Run `npm ci --ignore-scripts` and `npm run verify` with Node.js 24 or later. The second command runs the tests, builds the install ZIP, verifies its file list and checksum, compares its contents with the source, and runs the tests again on a fresh extraction. Run `npm run check:zip` alone to check a downloaded package against the corresponding checkout without rebuilding it.

PDF.js parses actual PDF bytes. The tests use a canvas renderer, DOM fixtures, and simulated Chrome APIs. They include a 216-page document with mixed page sizes and viewer layouts in which only four page headings are loaded. A warning about indexing PDF objects is expected for the intentionally malformed input. The tests do not sign in to Google, install the extension or upload files.

## Test an installed copy

Use a desktop Chrome profile. Use a disposable test file for any Drive upload.

1. Follow the [installation steps](../README.md#install). Pin the green V and check for extension errors. After an update, reload existing PDF tabs.
2. Press **Alt+Shift+O** and select **Try a sample**. Repeat this test offline. The reader must display three pages. Check `j k`, `d u`, `G`, `gg`, `2G` and `[` / `]`. Check horizontal panning with `h l` after zooming in. Press `0` for width and `f` for a full page.
3. Press `/`, type `orbit`, then press **Enter**. Expect two matches on page 2 and one on page 3. Check `n`, `N` and **Esc**. Press **Ctrl+F** or **Cmd+F** to reopen search. Press **Esc** in an edited page field and verify that the page stays the same.
4. Click a link at the bottom of a sample page. Use `''` to go back. Rotate with `r`, check the same link again, then press `R`. Use `F` and **Esc** to enter and leave focus mode.
5. Type `2Gma`. Press `b`, verify mark a, then enable resume. Use the outline to go to page 3. Click **Open**, reopen the sample and verify page 3. Type `'a` to confirm the saved mark jumps to page 2. Disable resume and reopen to verify a fresh start.
6. Cycle all six modes with `t`. Choose **Pro Hacker Electric** and a cyan ink. Compare the swatches on page 3 with `p`. Check that the preference survives reopening. Verify that clearing saved places keeps the theme and enabled sites.
7. Drop a non-PDF onto an open file. Verify that the original stays open. Drop [the password test file](../tests/fixtures/locked.pdf) and cancel. Try again with a wrong password and then `read-test`. Reopen it to confirm it asks again.
8. Open the [public guide](https://docs.nvidia.com/dgx/dgx-spark/dgx-spark.pdf). Use **Alt+Shift+P** and confirm Google opens another tab. Check `?`, `110G`, `ma`, `G`, `'a`, `''`, `t` and `p`. Also try the [page 110 link](https://docs.google.com/gview?url=https%3A%2F%2Fdocs.nvidia.com%2Fdgx%2Fdgx-spark%2Fdgx-spark.pdf#page=110). If a second Vim extension responds to the same keys, exclude the Google viewer paths in that extension.
9. Enable automatic PDF links on a public site. Confirm that ordinary same-origin PDF links open Google Viewer. Confirm that modified clicks and download links keep their normal behavior. Remove the site in Chrome and test again. Confirm that **Shortcuts and saved places** reflects your assignments at `chrome://extensions/shortcuts`.
10. For an optional Drive check, select **Drop in Drive** and confirm the account. Drop a uniquely named disposable PDF on empty space in My Drive. Double-click it if necessary. Check the controls in the embedded preview and in a separate tab. Confirm that the file stays a PDF and its sharing settings are unchanged.

See [Chrome's installation and reload guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) and [Google's upload instructions](https://support.google.com/drive/answer/2424368?hl=en).
