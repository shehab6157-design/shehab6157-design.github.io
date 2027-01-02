# RightPart

**The right part, every time.** A working prototype of digital work instructions that know what every part is, and check themselves. Any production company can load its own devices, parts, BOMs and steps, and every worker gets step-by-step guidance and answers to their questions from that company's data.

Live: **https://shehab6157-design.github.io/rightpart/**

Most assembly lines still build from step-by-step PDFs. One screw can go by four names (internal, customer, supplier, an old code), two screws can differ by 2 mm, and a PDF cannot check anything. When an engineering change swaps one screw for another and the instructions are never updated, the old screw keeps being fitted for years. RightPart connects the data so a computer catches that in milliseconds.

The demo library has two **fictional** products: a bench-top console, the *Nova-1* (10 steps; its instructions contain one deliberate mistake, step 7 still fits the screw an engineering change replaced, for the integrity check to find), and a desktop laser engraver, the *Lumen LX-1* (10 steps: frame, feet, gantry, belts, limit switches, laser module, controller, cables, focus, first test). The engraver is modelled on how such kits are commonly assembled; its parts, numbers and values are invented, and no manufacturer's documents were copied. No real company data is used anywhere.

## What it does

| | |
|---|---|
| **One part, every code** | Internal, customer, supplier, manufacturer, drawing and retired codes all resolve to one record, ignoring dashes, spaces and capitals. A code recorded for two parts is a stop. Typos get "did you mean". |
| **Reads codes** | `ISO 7380 M3x8 A2`, `DIN 912 M4x10 12.9`, `#4-40 x 1/4 PPH`, `AF-7045-M3-6-A2`: every piece explained in plain words. |
| **Drawn from the data** | Screws, nuts, washers and standoffs are drawn from their own spec in 2D and 3D, at true size on a calibrated screen or a printed label. The picture cannot disagree with the data. |
| **Look-alike guard** | Finds parts that are easy to confuse (length, diameter, metric vs inch, Phillips vs Pozidriv, plain vs lock nut, duplicate records) and names the difference. |
| **3D guide, few words** | The whole product turns in 3D. Press Start and each step shows only its parts: they fly into place, and numbered spots appear as they land (the red, pulsing **1** is where to start). Every picture in the strip carries its code and size beside the quantity. Tap a part, on the model or in the strip, and the camera flies to one of them in its place and stops when it fills about a third of the view: a tag on a leader line gives its code and size and stands beside the part, never on it; the tag counts the places of the step on screen (“3 of 6”: a screw fitted in step 7 and again in step 9 is counted, and flown to, for the step you are on), any other place still in view keeps a ring, and everything else turns to glass. Tap a ring or another place of the same part and the camera goes to that one. **See it alone** shows one place of that part by itself on a plain grey stage, so a white cover, a black screw and a clear gauge all stand out. A screw or standoff is turned to be seen from the side and a nut or washer on its face, and it turns slowly about its own axis, so its marks stay still: the length beside it, the thread across its tip, and the head named on a line (“Button head / Hex socket 2 mm”: a key size is named as one, so it is not read as a height), each from the part's own record and each beside its own mark. Seen end-on, a length is not drawn at all. A product with no 3D model, or a browser with no 3D, shows the dimensioned drawing made from the same record instead, and the whole product becomes the list of its steps. The card itself stays short — a name, one row of facts and the two ways in — so it never covers more than 45% of the screen. **More details** opens in place, without leaving the guide, and leads with anything the check found and every code the part goes by, then what it does, why this one, what goes wrong with the wrong one, tool and torque, and its look-alikes side by side with the difference named. Pinch, double-tap or use the +/− buttons to zoom, **Reset view** to come back, and **Show codes**, inside a step, to tag every part of the step at once: one tag per part, joined by a short line to that part's own numbered spot (or to the part itself while its spot is not on screen), so a number and its code read as one. A tag is never laid over another tag or over a numbered spot, from any angle and at any zoom: where the free area is too small for whole tags (a small phone, a tall card) they drop the size line and keep the code, and the lines pass under the spots, never across a number. Anything the integrity check found about a part appears on its card and its tag in the usual warning colours. Swipe or tap the numbers to move between steps. Every part is drawn from its own record when the page runs, with nothing downloaded: the thread on a screw is drawn in relief at the pitch the data gives, so an M3 × 0.5 shows twenty turns over 10 mm; a Phillips, Pozidriv, hex or Torx recess is cut into the head with depth, a slot is cut right across it from rim to rim, and the head keeps the width and height its record gives; a Pozidriv carries the four fine lines at 45 degrees that tell it from a Phillips; metal takes a faint grain and plastic a faint moulded face, at the same real size on every part, so two finishes no longer differ only in colour and a big cover stays clean from a distance; the big parts have their sharp edges broken and take the shadows of what is fitted on them; and clear acrylic is see-through, the far edges of a block showing through its near ones. |
| **Build guide** | Each step: which parts, how many, torque, tools, how, why, what to check, in a text view for learning and a build mode with bin scanning. The 3D model is generated from the library (an M3 x 10 is really 10 mm long). |
| **Learn and Build modes** | Learn: explanations and "More about this part". Build: scan or type the bin code before fitting; wrong part = red stop with the reason; a critical issue needs a recorded supervisor decision; everything goes into a build record. |
| **Integrity check** | BOM vs instructions vs change history vs part records: likely wrong part in a step, **the right part in the wrong place** (quantities add up per device, so swapped places pass every count — the BOM line's *where* text is matched to the step, and a fastener the BOM places in one step but the instructions fit in another is reported, whether two places were swapped, three rotated or one screw simply fitted a joint early: critical where the wrong part still threads into that hole and leaves with the unit, a warning where it cannot be fitted there at all and the step stops the line), one code for two parts, unknown codes, retired parts, quantity mismatches, revision mismatch, old codes, codes that spell a different size, duplicates, look-alikes on the same device, missing torque, **a step torque the part record disagrees with**. Matching words are never proof on their own (“PCB to standoffs” names screws that belong to the board step), so where the place cannot be confirmed the check says *totals match, places not checked*, and which step the words pointed at, instead of giving an all-clear. |
| **Health check** | One page that answers "can we trust our documents to put the right part into every unit?": a score out of 100 that can be redone by hand, the findings built into every unit, what to fix first, a cost estimate from the company's own two numbers (units built a year, cost to correct one unit) counted from the engineering change the instructions missed, and a report to print, save as PDF or share. Worked out on the device. |
| **Identify a loose part** | Lay it on the screen and measure it (calibrated with a bank card), photograph it (the identifier learns your parts on the device), or scan any code. |
| **Bin labels** | 100 by 50 mm, Code 128 barcode, every code the part goes by, a "NOT M3 x 10" warning, and the part's outline at actual size. |
| **Training** | Fastener basics (heads, drives, threads, length, materials) and a quiz generated from the real device. |
| **Every company, its own data** | Each company is a separate space with its own library. **Load company data** takes all its files at once (Excel, CSV, PDF, JSON), recognises what each table is, loads it and checks everything. Switch between companies from the header. |
| **Reads your PDFs** | The work instructions a company already has: steps, the parts each step names (by any of their codes), quantities, torques, tools, warnings and checks are read on the device, and every code the parts list does not know is listed. Steps stay drafts, marked in the guide, until an engineer compares them with the PDF and ticks Reviewed. |
| **Ask a question** | "Which screw goes in step 7?", "torque for 100-0233?", "what is C-55013?", "difference between M3x8 and M3x10". Answers come from the company's own data, with the source of each one, offline and without AI. It never guesses a torque or a part number, and it warns when the data disagrees. Questions are understood in 20 languages. |
| **Every language on the line** | The interface in English and Hebrew (right to left), with 18 more languages being translated. Step text can be translated into any language; a translation that changes a number is held back. |
| **Learned from nature** | Seven safeguards copied from designs that already work in creation (page *Learned from nature*): **learned mix-ups** (immune memory: every wrong part stopped is remembered at its step, warns the next person and trains new people), **signal marks** (character displacement: look-alikes on one device get different colour + shape marks on labels and screens), **quorum light** (an AI answer is held back when a number or code is not in the records it cites), **night watch** (a second look, point and call, in the early-morning hours), **light sync** (signed, fountain-coded animated QR between tablets: no network, no server), **floor trails** (anonymous marks per step that fade by half in 14 days) and **sealed chambers** (library versions and completed builds sealed into a SHA-256 chain, checked offline). |
| **Sign in (optional)** | A company server shares one library between people and tablets, with roles (owner, admin, engineer, supervisor, operator, viewer), numbered library versions, uploaded build records and optional AI answers from the company's records. See [backend/README.md](backend/README.md). |
| **Problems to expect** | The problems products like this, and the companies using them, have run into, with sources: in the app and in [docs/PROBLEMS.md](docs/PROBLEMS.md). |
| **Private and offline** | Installs as an app and works without a network. Without a company server, all data stays in the browser: no account, no tracking. |

## Five-minute tour

1. **Home**, then **Lumen LX-1 laser engraver**: the 3D guide opens. Turn it, press **Start**, watch step 1 build the frame, tap a part, then **More details**.
2. **Home**, then **Examples**: `C-55013` (customer code), `DS-103-308` (one code, two parts), `100-0283` (typo).
3. **Check**: the integrity check finds that step 7 fits `100-0234` (M3 x 10) where BOM rev C asks for `100-0233` (M3 x 8), and names the engineering change that never reached the instructions.
4. **Health check** (on Home and under More): the demo scores 62 of 100, *At risk*, because one finding is built into every unit. Change the example numbers (units a year, cost to correct one unit) and press **Print or save as PDF**.
5. **Build**, then **Nova-1**, then **Text view**: walk the 10 steps. Step 7 is flagged.
6. **Nova-1**, then **Start a build**: scan or type `AF-SO-M3-12-MF` at step 1 (wrong standoff: red stop), then `C-55030` (right one: green).
7. **Identify**, then **Measure**: calibrate with a card, lay a screw on the screen, drag the handles.
8. **Part page**, then **Bin label**, then print at 100 %.
9. **Ask** (the button at the bottom right of every page): open step 7, press Ask, and ask "which screw here?".
10. **Learned from nature**: at step 3 the guide warns that `100-0232` (Pozidriv) was picked by mistake before; *Try it for 10 minutes* turns on night watch for a build; the device page shows floor trails; *Light sync* sends the library to a second phone through its camera.
11. **Set up this company**, then **Try the sample PDF**: a fictional two-page work instruction becomes five draft steps; the check flags its old code, its unknown code and the missing BOM.

## Your own company

1. Press the company name in the header, then **Add a company**. Each company gets its own storage; the demo stays as it was.
2. **Load company data**: drop every file at once (Excel `.xlsx`, CSV, PDF work instructions, a RightPart `.json`). Each workbook sheet is read on the device and recognised as a parts list, a BOM, a step list or a list of codes, from its column names (SAP, Priority, Oracle and similar exports, in English, Hebrew, Arabic, German and more) and its values. You see what each column was read as and can change it; then everything loads in one go and a report lists what does not add up (unknown codes, codes for two parts, fasteners without a size, devices without a BOM or steps, critical findings). *Try the sample files* loads a fictional company (`data/sample-company.xlsx`). Then **Open the health check** for the score, what to fix first and a report to print.
3. Or follow **Set up this company** step by step: import parts, then BOMs, then steps (read from your PDF work instructions, imported from a spreadsheet, or written in the editor), then print bin labels and run the integrity check.
4. To share one library between people and tablets, connect a company server and sign in (see [backend/README.md](backend/README.md)). Without one, the data stays on the device it was loaded on: export it from **Data and records** to move it.

Everything you import stays in this browser (IndexedDB) unless you publish it to your company server.

**Parts CSV** (in Excel, Save as CSV; comma, semicolon or tab). Download the template in the app. Columns:

`id, category, name, designation, thread, d_mm, pitch_mm, length_mm, head, drive, drive_size, material, torque_nm, tool, status, replaced_by, function, why, if_wrong, tips, customer_codes, supplier_codes, manufacturer_codes, drawing_codes, legacy_codes`

- Only `id` is required (`part_number`, `pn` and `description` are understood too).
- Several codes in one cell: `AF-7380-M3-8-A2@Alpha Fasteners|DS-103-308@Delta Supply` (`@` names the source).
- If size columns are empty, they are read from `designation` or `name` (`ISO 7380 M3x8 A2` fills head, drive, thread, length and material).

**BOM CSV**: `device_id, device_name, bom_rev, item, code, qty, where`. The code can be any code of the part; `qty` can be `A/R`.

**Steps CSV** (one row per step; download the template in the app): `device_id, device_name, instructions_rev, step, title, summary, parts, tools, instructions, checks, warnings, why, critical, esd, image`.

- `parts`: `100-0233 x4 @0.6; 500-4001 x A/R; 200-1002` (any code of the part, `x` quantity, `@` torque in Nm, `A/R` for as required). Parts are separated by `;`.
- `tools`, `instructions`, `checks` and `warnings`: separate items with `|` or put one per line inside the cell. A warning can start with `warning:`, `caution:` or `notice:`.
- `critical` and `esd`: `yes` or empty.
- Importing steps for a device replaces that device's steps and keeps its BOM, so a device is updated by importing its steps again. Devices that do not exist yet are created.

The step editor checks each step against the BOM as you type: unknown codes, parts not in the BOM, retired parts, look-alikes and missing torques.

**Steps from a PDF**: any PDF with text in it (exported from Word or a document system; scans need text recognition first). RightPart understands:

- step headings like `Step 3: Fit the bezel`, `3.0 Fit the bezel`, or a numbered list (`1.`, `2.` …), in English, Hebrew, Arabic or Russian (`שלב 3`, `خطوة 3`, `шаг 3`); a table of contents is skipped;
- part codes by any code the parts library knows, also across spaces (`ISO 7380-1 M3x8 A2`), with quantities written as `4 x CODE`, `CODE x4`, `CODE (4)`, `4 screws CODE`, `CODE qty 4`, or in a parts table;
- torques in Nm or inch pounds, placed on the part named on the same line;
- `Tools:`, `Parts:`, `Check:`, `Warning:`, `Caution:` and `Note:` lines (and their Hebrew and Arabic words), ESD notes, and the document number, revision and product name;
- headers and footers repeated on every page are ignored.

Each step remembers its PDF and page. It stays a draft until an engineer ticks **Reviewed** in the step editor; the guide, the Ask answers and the integrity check show the warning until then. Part numbers made only of digits are matched when the library knows them, but are not listed as unknown codes. The sample in `data/sample-work-instruction.pdf` is built from `tools/sample-work-instruction.html` (print it to PDF from Chrome).

**Library JSON** (everything, including steps and 3D scenes): see `data/demo-library.json`. In short:

```text
{ schema: "rightpart/1",
  parts:   [{ id, category, name, designation, spec: { head, drive, thread, d, pitch, length, material, ... },
              aliases: [{ type: customer|supplier|manufacturer|drawing|legacy, code, source, note }],
              torque: { value, unit }, tool, status, replacedBy, details: { function, why, ifWrong, tips } }],
  devices: [{ id, name, bom: { rev, lines: [{ item, code, qty, where }] },
              instructions: { rev, steps: [{ id, title, summary, parts: [{ code, qty, torque?, note? }],
                                             tools, instructions, checks, warnings, why, critical, esd }] },
              changes: [{ rev, eco, date, text, parts }],
              scene: { overview, cameras, objects: [{ kind, code, step, pos | at+dir, from, order, ... }] } }] }
```

Scene objects are drawn from the data: `fastener` (one per position in `at`, drawn from the part's own spec, flying in along `dir`), `cable` (`points`, `color`, `radius`), `tie`, and for everything else `model`, a group of simple shapes in millimetres (y up, z toward the front):

```text
{ kind: "model", code: "820-0001", step: "S6", pos: [0, 82, 58], from: [0, 0, 170], order: 0,
  shapes: [ { t: "box", s: [w, h, d], p: [x, y, z], r: [rx, ry, rz], m: "plastic-black" },
            { t: "cyl", d: 12, d2: 8, h: 20, p: [x, y, z], m: "alu" },
            { t: "profile", size: "2040", len: 560, axis: "x", m: "alu-black" },
            { t: "torus", R: 10, tube: 2 }, { t: "bar", a: [x, y, z], b: [x, y, z], w: 3, h: 3 },
            { t: "label", s: [w, h], text: ["LX-C1"], bg: "#2a2f36", fg: "#e9edf2" } ] }
```

`from` is where the part starts its flight (an offset), `order` which parts go in first; the numbered spots in the 3D guide follow `order`. Materials: `alu`, `alu-black`, `steel`, `rubber`, `plastic-black|grey|white`, `belt`, `wood`, `brass`, `acrylic-orange|clear`, `led-green|blue`, `laser`, `burn`, `warning`, `pcb` or any `#rrggbb`.

## How the health score is made

So that anyone can redo it by hand (the rules are in `js/core/health.js`, and the report shows the working):

1. Every assembly step counts 1 when the integrity check found nothing in it, 0.5 with a warning, 0.75 when its only warning is a look-alike part, and 0 with a critical finding. Every part in use is counted the same way. A device with no BOM counts each of its steps as 0.5 at most; instructions on an older revision than the BOM count each step as 0.75 at most.
2. Steps count for 60 % of the score and parts for 40 %.
3. Critical findings take points off: 12 for the first, 6 for each one more, 40 at most.
4. With any critical finding the score cannot be above 69.

90 and above is *Healthy*, 70 to 89 *Needs attention*, 50 to 69 *At risk*, below 50 *Critical*.

*Built into every unit* means a critical finding that, if the BOM is right, every unit made from those instructions carries: the wrong part, the right part in the wrong place, a part the BOM does not list, the wrong number of fasteners, or a retired part. The cost estimate multiplies the company's own units a year by its own cost to correct one unit, and counts the units since the date of the engineering change the instructions missed. It is arithmetic on the documents, not a prediction: it assumes a steady build rate, leaves out scrap, delays, complaints and recalls, and if the BOM is the document that is wrong, the units are fine. The demo's numbers are examples and are marked as such; a company's own space starts empty.

## Before using it with real data

- **Confidentiality.** This site is public. Never commit real drawings, BOMs or customer part numbers to this repository. Import them only on devices your company approves; they stay in that browser.
- **Regulated production.** In medical-device manufacturing, software that guides or records production is part of the quality system: it must be validated and released under document control (ISO 13485 §4.1.6 and §7.5.6, FDA QMSR / 21 CFR 820) and, for electronic records and signatures, meet 21 CFR Part 11. Run RightPart as a pilot alongside the controlled work instructions, never instead of them.
- **Demo values are illustrative.** Torques and specs in the demo library are invented for the fictional device.

## How it is built

Plain HTML, CSS and JavaScript modules: no framework, no build step. Serve the folder and open it.

```
index.html            app shell (strict Content Security Policy: scripts from this site only)
css/app.css           design system, light and dark
js/app.js             router, global search, navigation, company switcher
js/store.js           one IndexedDB database per company, and the list of companies
js/cloud.js           optional company server: sign-in, roles, library versions, record upload, AI answers
js/askui.js, askpanel.js   the Ask chat (page and panel)
js/importflows.js     CSV and JSON imports shared by the setup, data and editor pages
js/pdfimport.js       reads a PDF on the device (pdf.js, loaded only when used) and previews the draft
js/problems.js        the "Problems to expect" list (docs/PROBLEMS.md is generated from it)
js/healthui.js        the score dial and the health banner shown on Home, on the Check page and after loading
js/core/              pure logic, runs in the browser and in Node tests
  assistant.js        answers questions from the data, offline, with sources (no AI)
  pdfsteps.js         drafts steps from the text of a PDF work instruction
  decode.js           reads designations: ISO/DIN standards, metric and inch threads, drives, materials
  model.js            the index: every code -> one part, search, where-used
  lookalike.js        similarity of fasteners, whether one can take another's place, and the difference in words
  audit.js            the integrity check
  verdict.js          what a scan at a step means: right part, wrong part, or one the documents disagree about
  health.js           the health score, what is built into every unit, and the cost estimate
  importer.js         CSV / JSON import, including steps
  code128.js, csv.js, dims.js
js/draw.js            parametric 2D drawings (true scale)
js/viewer3d.js        3D assembly viewer (three.js), parts generated from specs; numbered spots, part close-ups, 3D part pictures
js/posters.js         product pictures for cards, rendered once from each product's 3D scene and kept on the device
js/gauge.js           screen calibration and on-screen measuring
js/vision.js          on-device photo identification (TensorFlow.js + MobileNet v1, loaded only when used)
js/scan.js            barcode scanning (BarcodeDetector, or ZXing)
js/views/             one file per page (show.js is the full-screen 3D guide)
data/demo-library.json   the fictional demo library: the Nova-1 console and the Lumen LX-1 laser engraver
backend/              optional company server (Supabase): schema with row-level security, tests, AI function
docs/PROBLEMS.md      problems to expect, with sources
vendor/               three.js (tree-shaken bundle), TensorFlow.js, MobileNet weights, ZXing, supabase-js, pdf.js
sw.js                 offline cache
tests/                node --test
tools/measure-guide.mjs   measures the 3D guide's layout in a headless Chrome (card height, controls on screen, tags and dimension labels clear of each other, the code tags again after the view is dragged and zoomed), on two screen sizes in English and Hebrew; ends with an error code when a check fails
```

Run locally from the repository root:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/rightpart/ (the offline cache is skipped on localhost; add `?sw=1` to test it).

Run the tests from this folder (Node 18 or later, no install needed):

```bash
node --test tests/*.test.mjs
```

The three.js bundle exports only what `js/viewer3d.js` uses (listed in `vendor/three/three-entry.js`). After adding a name there, rebuild it with esbuild from a folder where `three` is installed:

```bash
npx esbuild three-entry.js --bundle --format=esm --minify --target=es2020 --legal-comments=eof --outfile=three.bundle.js
```

When you change a file listed in `sw.js`, bump `VERSION` there so installed copies update.

After editing `js/problems.js`, regenerate the document:

```bash
node tools/problems-md.mjs
```

## Next steps

- Pilot on one sub-assembly with real data on an approved private copy
- Read codes, BOMs and changes from the ERP or PLM so the check runs on every change
- Load the real 3D model from CAD (glTF)
- Instructions in Hebrew, Arabic, Russian and English with right-to-left layout
- Electronic signatures, then validation
- Single sign-on with the company's accounts
- Text recognition for scanned PDFs, and AI help for documents without clear step numbers, approved by an engineer
- A shared photo identifier trained on the line's own parts
- Recall in one minute: which units were built from a step that was wrong, from the build records
- Rework that cannot be forgotten: removing a part reopens its step until it is refitted and checked
- A supervisor dashboard: wrong scans per step, doubts, questions asked and training scores

## Credits

[three.js](https://threejs.org) (MIT), [TensorFlow.js](https://www.tensorflow.org/js) and MobileNet v1 weights (Apache 2.0), [ZXing](https://github.com/zxing-js/library) (Apache 2.0), [supabase-js](https://github.com/supabase/supabase-js) (MIT) and [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0). The Nova-1, its parts, codes and suppliers are fictional.

## License

Copyright (c) 2026-2027 Shehab Shibli. All rights reserved. You may use the demo and read the code. Anything else, including use in a factory or a company, needs my written permission: shehab6157@gmail.com. The parts named under Credits keep their own licenses.
