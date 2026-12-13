# Building from source

The ready-to-run HTML needs no build tools. These instructions apply to rebuilding the app on a development machine without patient records.

Use Node.js 22 or newer with npm. The build uses Tesseract's English tessdata_fast model. The default model path is the Debian tesseract-ocr-eng package location. Set TESSDATA_FILE to the absolute path of a local eng.traineddata file on other systems.

```sh
npm ci
npm test
npm run build
```

Open dist/Traceform.html locally. The build bundles the dependencies, model and WebAssembly binary, includes third-party licences and hashes the inline script for the content security policy. Rebuild after any source changes. Do not edit the generated HTML by hand.

## Components

- src/render.js uses PDF.js to render visible pages and trim margins. It uses image geometry to recover the print frame, without reading past visible redactions.
- src/ocr.js and src/worker.js run Tesseract in a disposable worker.
- src/analyse.js, src/numbers.js and src/graph.js recognise the form, digit masks, time grid, coloured strips and plotted observations.
- src/record.js joins continuation rows and creates the research object. src/summary.js formats the editable Markdown from that object without changing the research data.
- src/chart.js isolates chart pixels and text, removes printer margins and aligns continuation pages to a common time scale.
- src/pdf.js follows coloured ink boundaries into filled paths and places searchable text on a single sheet.
- src/reconstruct.js lays out timed readings, bars and estimated observations from structured data and clock geometry. src/drawing.js emits visible PDF text and vector primitives using the same PDF container writer.
- src/csv.js detects anaesthesia times and builds the sparse minute table from the structured record. Only the CSV uses the editable case times on the review screen.
- src/app.js handles file selection, review, cancellation, reset and downloads. Patient text is rendered as text, never as HTML.

Unit tests use synthetic records. Keep real records, page crops, exports and logs outside the source tree. For integration testing use approved, de-identified fixtures on an isolated device. Check invalid input, multiple chart continuations, both narrative columns, a missing comments section, overlapping values and a change in the white print margins. Reopen generated files with an independent reader. Check network activity with external connectivity disabled.

### First-use regression tests

After rebuilding, refresh the archive with `zip -j Traceform-offline.zip dist/Traceform.html README.md`. With Python Playwright and Chromium available, run `python3 tests/intake.py`. Each test loads the HTML from the packaged ZIP into a fresh offline browser context. The first interaction must reach file validation without touching the output checkboxes.
