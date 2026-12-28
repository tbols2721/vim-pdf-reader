# Third-party notices

The root MIT license covers the original extension code. This independent project has no affiliation with Google, Mozilla, or the Vim project.

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) is distributed under [Apache-2.0](vendor/LICENSE-PDFJS). This package bundles the original legacy browser and worker modules from [pdfjs-dist 6.5.438](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438). The selectable text layer styles in reader.css adapt PDF.js web/pdf_viewer.css for this reader. All other third-party notices in the JavaScript are preserved.
- The binary packs contain unmodified character maps, fonts and image decoders from that distribution. The index records the byte offset and length of each asset. See [Adobe CMaps](vendor/LICENSE-CMAP), [Foxit](vendor/LICENSE_FOXIT), [Liberation](vendor/LICENSE_LIBERATION), [JBIG2](vendor/LICENSE_JBIG2), [OpenJPEG](vendor/LICENSE_OPENJPEG), [QCMS](vendor/LICENSE_QCMS) and the corresponding LICENSE_PDFJS files in vendor/.
- [Terminal Reader](https://github.com/tbols2721/terminal-reader) supplied the green-on-black palette and keyboard conventions. The [Electric palette](https://github.com/tbols2721/hacker-theme-vscode/blob/master/src/theme.mjs) supplies the exact ink values and accents. No editor grammar is included.
- The development-only test PDF is an original one-page fixture with the text “Vim PDF Reader test file”. Its public test password is read-test. It is excluded from the install ZIP.
