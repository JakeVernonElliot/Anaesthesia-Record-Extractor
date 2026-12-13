# Traceform

Traceform converts an image-only SH Anaesthesia Record printout into two independently selectable single-page PDFs, JSON and CSV research files and editable Markdown notes. It runs on your computer. The supplied app includes the English OCR model, PDF reader, fonts and export code.

[Download the offline app](https://github.com/JakeVernonElliot/Anaesthesia-Record-Extractor/raw/refs/heads/main/Traceform-offline.zip) · [Build from source](BUILD.md)

## Open the app

1. Extract the ZIP into a local folder. Use a current desktop version of Google Chrome or Microsoft Edge with WebAssembly enabled.
2. Disconnect from networks for sensitive work. Double-click **Traceform.html**, or use **Open file** in the browser. No install, server, account or internet connection is required.
3. Select your outputs. Tick **Research data (CSV)** for a minute-by-minute table. Tick **Reconstructed chart** to create the optional data-based PDF. You can select it alone or alongside **Compiled record**. Drop **one unlocked PDF for one case** into the window or click **Choose PDF**. Keep the pages upright, in the original print order, including the first chart page with row labels.
4. After processing, compare the source and results. For CSV, verify the anaesthesia start and stop. You can correct these times without changing the other exports. Click the source to zoom. Use the page selector to move between pages and the category selector to check individual records. **Items to check** highlights some problems. It cannot detect every error.
5. Edit the revision notes if needed. Edits affect only the Markdown file. Save individual files or choose **Save all as ZIP**. Use **New record** to clear the current view and start again.

## Confidentiality

- The app reads the selected file locally. It does not start a service, call an API, load online resources, use analytics, register a service worker or store records in browser storage. The page has a content security policy blocking connections. The worker uses an in-memory filesystem.
- Use an approved offline device and a clean browser profile with extensions and sync disabled. Browser features, operating system backups, file history, downloads, crash reports and endpoint software are outside the app's control. Closing the tab is not secure erasure.
- **Every export may contain identifiers.** The JSON includes full cropped source-page images. The app provides no de-identification or encryption. Avoid synced folders. Follow local data governance and research requirements.
- Retain the original PDF securely. Do not rely on the traced document as the archive copy. Use the original to check redactions and verify important details.

## Read the outputs

**Compiled-record.pdf** is one searchable, custom-width chart. It keeps the clock row, names and totals, medications, gases, intake, monitors, plots, legend and case times. The record header, personnel, actions and comments are omitted from both the visible chart and the searchable text. Both PDFs omit these sections. The JSON and Markdown exports retain their original scope.

Traceform removes the printer margins between chart pages and aligns the time columns to the same quarter-hour scale. It does not fill gaps in the recorded observations. If the app cannot locate a labelled chart or detects mismatched chart rows or times, it reports a PDF error. You can still save the other selected files.

Zoom in and check the chart against the original, especially the times and values near each join. The PDF uses traced vector outlines, searchable OCR text and reconstructed headings and clock labels where recognised. Tracing cannot recover detail lost during printing. Fine strokes and colours may change, and OCR can misread values.

**Reconstructed-chart.pdf** is an optional, newly typeset chart. The app draws the labels and readings as visible, selectable PDF text. It draws the grid, dose markers, bars and observations as vector graphics using the extracted data. It includes no source images, traced lettering or hidden OCR layer. The time scale is continuous across pages. Reconstruction requires a readable clock and matching, recognised sections on each chart page.

- Compare this chart with the original printout. Recognition can omit or misread values, including unmarked ones. A star flags some uncertain results. Conflicting totals are marked **Check**. Blank cells do not imply zero.
- Orange bars represent detected portions of printed strips. Overlapping labels can leave bars without a numeric value. Breaks can result from printed text. Labels can repeat on continuation pages, so do not add them together.
- Event times are estimated from the grid. Graph values are approximate. Red dots can mix heart rate, pulse and pressure. Check the plot, doses, units and case times against the original before use.

**Research-data.csv** is an optional UTF-8 table for one case. The first columns are `variable` and `units`, followed by every elapsed minute from `0` through the anaesthesia stop, inclusive. For a 12:00 start, a 0.5 mg metaraminol bolus at 12:05 appears in the `metaraminol` row with units `mg` under `5` (column H). You can export the CSV alone or with the JSON.

- The app uses the anaesthesia start and stop in Case Times or explicitly timed actions. Enter missing or conflicting times on the review screen. An earlier stop means the next day. Use CSV for cases under 24 hours. Check the displayed range before saving.
- The table contains recognised timed doses, gas and infusion readings, intake, monitor and ventilator readings and plot estimates. A blank cell means no usable value was extracted for that minute. A recorded zero stays zero. Untimed totals and readings outside the selected range are excluded. Values are never carried forward or interpolated.
- `[rate label]` and `[bar label]` use the position of printed text on the chart. These values can repeat across pages. Do not sum them or use their positions as administration or rate-change times.
- `[estimate]` indicates an approximate reading from the graph. The mixed red trace can include heart rate, pulse and pressure. A blank unit means the variable is dimensionless or the unit could not be established. `Event -` rows use 1 for an explicitly timed action.
- Additional values for the same variable, units and minute occupy numbered rows such as `[2]`. Check those rows for true repeats and OCR artefacts. The CSV does not contain source images, free-text notes or confidence scores. Check uncertain readings and overlapping gas labels against the original and JSON before analysis.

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

**Revision-summary.md** separates operation details from the preop assessment and groups findings by body system. It omits the PowerNote review, surgical sign-in, risk and plan discussions, the intraoperative events section and app review prompts. Clinical comments remain separate. These changes affect the summary only.

Maintenance lists each gas or infusion row separately. Medications are ordered by first recorded dose. Repeated doses appear with their times after the recorded total. For infusions without timed doses, the first detected strip determines sort order only. Untimed entries follow timed entries. The induction list covers the ten minutes before through five minutes after the recorded induction time. Proximity does not establish the reason for a dose. Ventilation ranges reflect recognised chart readings and can include artefacts. Review the notes against the printout before saving.

## Limitations

The detailed parser targets the upright 977 × 1265 image format, including split-image pages and variable numbers of chart, actions and comments pages. It uses the printer's section rules, row pitch, text colours, clock glyphs and graph scales. Other layouts receive basic OCR where possible. Scanned copies, resampling, unexpected page layouts, handwriting or a missing first page can disrupt extraction. Very large records can exhaust browser memory.

Some printed gas and temperature values overlap and cannot be separated reliably. Chart points may be missed, duplicated, misclassified or shifted. Automatic recognition can misread digits, units, names and negations. OCR scores and agreement between two readings do not guarantee accuracy. Verify the source before research use, validate the parser on an independent sample, and retain uncertainty and missingness in analysis. This is an unvalidated research and revision tool. It does not provide clinical advice or reconstruct undocumented plans.
