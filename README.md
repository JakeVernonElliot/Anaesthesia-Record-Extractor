# Traceform

Traceform converts an image-only SH Anaesthesia Record printout into a searchable single-page PDF, a JSON research file and editable Markdown notes. It runs on your computer. The supplied app includes the English OCR model, PDF reader, fonts and export code.

[Download the offline app](https://github.com/JakeVernonElliot/Anaesthesia-Record-Extractor/raw/refs/heads/main/Traceform-offline.zip) · [Build from source](BUILD.md)

## Open the app

1. Extract the ZIP into a local folder. Use a current desktop version of Google Chrome or Microsoft Edge with WebAssembly enabled.
2. Disconnect from networks for sensitive work. Double-click **Traceform.html**, or use **Open file** in the browser. No install, server, account or internet connection is required.
3. Select your outputs. Drop **one unlocked PDF for one case** into the window or click **Choose PDF**. Keep the pages upright, in the original print order, including the first chart page with row labels.
4. After processing, compare the source and results. Click the source to zoom. Use the page selector to move between pages and the category selector to check individual records. **Items to check** highlights some problems. It cannot detect every error.
5. Edit the revision notes if needed. Edits affect only the Markdown file. Save individual files or choose **Save all as ZIP**. Use **New record** to clear the current view and start again.

## Confidentiality

- The app reads the selected file locally. It does not start a service, call an API, load online resources, use analytics, register a service worker or store records in browser storage. The page has a content security policy blocking connections. The worker uses an in-memory filesystem.
- Use an approved offline device and a clean browser profile with extensions and sync disabled. Browser features, operating system backups, file history, downloads, crash reports and endpoint software are outside the app's control. Closing the tab is not secure erasure.
- **Every export may contain identifiers.** The JSON includes full cropped source-page images. The app provides no de-identification or encryption. Avoid synced folders. Follow local data governance and research requirements.
- Retain the original PDF securely. Do not rely on the traced document as the archive copy. Use the original to check redactions and verify important details.

## Read the outputs

**Compiled-record.pdf** places cropped pages edge to edge in print order on a custom-width sheet. Open at actual size or zoom in and pan. The visible shapes are traced vector outlines, with a separate searchable text layer. The source is an image. Tracing cannot recover detail lost during printing. Fine strokes and colours may change, and searches depend on recognition quality. Repeated page headers are retained.

**Research-data.json** is one JSON object per case. The following fields are useful for analysis.

| Field | Contents |
| --- | --- |
| `header`, `procedure`, `caseTimes`, `personnel` | Case metadata and readings from the header and side panels |
| `medications`, `intake` | Printed label, route, total, numeric amount and unit where recognised, individual chart marks and strip positions |
| `monitors`, `gases` | One entry per chart row. Each `readings` item includes the source page, position, estimated clock time when available and recognised value |
| `strips` within a row | Source box, coloured bar segments, visible bar labels where detected and possible review notes. Labels can repeat at page breaks. Do not sum bar labels or interpret bar gaps as definite clinical stops |
| `actions`, `comments` | Time-ordered print entries, assessment and action fields, repeated values, continuation text, source locations and comments. `inheritedTime` marks headings without an explicit clock |
| `plots` | Approximate colour-based graph samples, possible pressure symbols and raw colour runs. The upper scale assumes 0–200 and the lower scale 0–100. Red traces can mix heart rate, pulse and pressure |
| `pages` | Cropped dimensions, text lines and bounding boxes. OCR scores are engine scores, not probabilities. A null score indicates another recognition method |
| `sourcePagesPNG` | PNG data URLs of the cropped printouts. Array index zero corresponds to page 1 |
| `warnings`, `requiresReview`, `conflict` | Review cues. `total` retains the OCR reading. `totalDigits` stores the separate digit match. Conflicting totals and administration sums can leave `amount` null |

Boxes use pixel coordinates from the upper left in the order left, top, right, bottom. Page numbers start at 1. Missing or empty data never imply a negative finding or zero. Chart times are rounded to minutes using the printed quarter-hour grid. Times can cross midnight. Reconcile dates before joining observations. Review units before pooling records.

**Revision-summary.md** is readable in a plain text editor. The summary groups recognised events by stage. The induction section separately lists chart marks from 10 minutes before to 5 minutes after a recognised induction timestamp. This is a reading aid, not evidence of why a drug was given. Ventilation ranges summarise recognised chart readings. They may include artefacts and do not establish prescribed settings.

## Limitations

The detailed parser targets the upright 977 × 1265 image format, including split-image pages and variable numbers of chart, actions and comments pages. It uses the printer's section rules, row pitch, text colours, clock glyphs and graph scales. Other layouts receive basic OCR where possible. Scanned copies, resampling, unexpected page layouts, handwriting or a missing first page can disrupt extraction. Very large records can exhaust browser memory.

Some printed gas and temperature values overlap and cannot be separated reliably. Chart points may be missed, duplicated, misclassified or shifted. Automatic recognition can misread digits, units, names and negations. OCR scores and agreement between two readings do not guarantee accuracy. Verify the source before research use, validate the parser on an independent sample, and retain uncertainty and missingness in analysis. This is an unvalidated research and revision tool. It does not provide clinical advice or reconstruct undocumented plans.
