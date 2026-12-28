# Manual checks for a new Chrome build

Use a separate Chrome profile for installation testing. Use only a test file you can upload if you choose to check Drive.

1. Load the extracted install ZIP at `chrome://extensions`. Check for extension errors. Pin the green V.
2. Press **Alt+Shift+O**. Drop a local PDF. Navigate with `j k`, `d u`, `G`, and `gg`. Zoom in, pan with `h l` and press `0` to fit. Check that only nearby pages are rendered on a long file.
3. Press `/`, enter a word and press **Enter**. Check `n`, `N` and **Esc**. Confirm that typing in the page, search and password fields does not scroll the PDF.
4. Open the repository test file `tests/fixtures/locked.pdf`. Enter a wrong password, then `read-test`. Close it and verify it asks again.
5. Cycle all six modes with `t`. Choose **Pro Hacker Electric** and a cyan ink. Press `p` twice. Reopen the reader to verify saved preferences.
6. Open a [public PDF](https://docs.nvidia.com/dgx/dgx-spark/dgx-spark.pdf). Click the extension. Check that Google opens in another tab and displays the guide. Check `?`, `G`, `gg`, `t` and `p`. Try the context menu on the [guide index](https://docs.nvidia.com/dgx/dgx-spark/).
7. Enable automatic PDF links for the public site. Verify that an ordinary same-origin PDF link opens the viewer. Verify that a modified click keeps its native behavior. Disable the setting and try again.
8. For an optional upload test, use **Drop in Drive**, confirm the account and drop one uniquely named sample PDF on empty space in My Drive. If it does not open automatically, double-click it. Verify the controls in both the embedded preview and the separate tab. Confirm the original stays a PDF and sharing is unchanged.
9. Check the offline reader after disconnecting from the network. Local navigation and rendering must still work.
