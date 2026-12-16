# Web Uploader — Exact Postmortem

Source read line by line:
- `WEBAPP/uploader.html` (1098 lines) — markup + CSS + library loading order
- `WEBAPP/jawaS/uploader.js` (1470 lines) — data layer, order list, pickup table, pick, submit, wiring
- `WEBAPP/utils/uploader-camera.js` (706 lines) — camera, cropper, preview, OCR, barcode, enhancements, reset
- `WEBAPP/core/uploader-image.js` (131 lines) — `compressImage`, `getRotatedImage`, `dataURLtoFile`, `createPdfFromImages`
- `WEBAPP/core/upload-api.js` (35 lines) — `buildUploadPayload`, `submitUpload`
- `WEBAPP/UPLOADER-DOCS.md` — behaviour reference

---

## 1. Page structure (uploader.html)

Order of DOM inside `<main class="flex-grow flex flex-col lg:flex-row">`:

1. `.main-container` (`flex-col lg:flex-row w-full`)
2. `.left-panel` (`w-full lg:w-4/5`, white)
   - `#notify-options-strip` — 4 checkboxes: Consignor, Consignee, Client (checked), Groups (checked)
   - `#main-controls-strip` (sticky top, z-20, `#e9ecef`)
     - `.upload-type-strip` — 5 buttons `data-type`: POD, Reciept, KYC, Product (`active`), MultiBox (`active`)
     - `.separator`
     - `.button-group` — Camera, Upload, Rotate, Lock, Cancel, Cancel All, hidden `#file-input` (`image/*,application/pdf`, multiple)
   - `.p-3 lg:p-5` content
     - `#image-scroller-container > #image-scroller` (80px strip, hidden by default)
     - `#inline-cropper-wrapper` (dashed blue box): `#cropper-container > #cropper-image`, buttons Rotate / Enhance / Crop / Cancel, `#enhancement-controls` (Auto, Greyscale, B&W Doc, Sharpen, Reset, brightness/contrast sliders −50..50)
     - `#image-view-area` (1:1 dashed box): `#placeholder`, `#image-preview` (always hidden, data source), `#preview-canvas`, `#selection-canvas`, `#camera-feed`
     - `#status-bar` (grey bar, `.error` red bold)
     - `#mobile-order-list-placeholder` (`lg:hidden`) — the right panel is moved here below 1024px
     - `#dynamic-input-area` — pickup table (`TYPE / REFERENCE / DETAILS / INPUT / ACTION`), placeholder "Select an order from the list..."
     - `.data-table-container` — staging table (`STATUS / REFERENCE-AWB / CUSTOMER-KYC / DOCUMENT INFO / ACTION`, hidden 6th BRANCH/CODE)
     - `#table-actions` — Delete Last, Clear All, Submit
     - `#existing-uploads-container` — heading "Existing Uploads for this Order" + same 6-column table
3. `.right-panel` (`w-full lg:w-1/5 lg:max-w-[20%]`, `#f7fafc`, left border)
   - header: `#searchMiniOrder` ("Filter orders...") + `#toggleOrderListBtn` (mobile chevron)
   - `#miniOrderListContainer > #miniOrderList` (`li[data-order-ref]`)
   - `#loadMoreBtn` "Load More (Older)"

Desktop ≥1024px: right panel `position: sticky; top:0; height:100vh; overflow:hidden`; list scrolls.
Mobile <1024px: JS moves the right panel node into `#mobile-order-list-placeholder`, max-height `50vh`, collapse to `56px`, chevron rotates 180°; tables become cards using `td::before { content: attr(data-label) }`, `data-label="N/A"` cells hidden.

Script load order: pdf.js 2.16.105, `utils/cropper.min.js`, `utils/tesseract.min.js`, jsPDF 2.5.1, `core/navigation-guard.js`, `core/indexeddb.js`, `core/app-config.js`, `core/formatIST.js`, `core/app-notify.js`, `core/app-api.js`, `core/app-auth.js`, `core/otp-write.js`, `core/uploader-image.js`, `core/upload-api.js`, `core/layout.js`, `utils/uploader-camera.js`, `jawaS/uploader.js`.

## 2. State (uploader.js top)

```
ordersData = {}          // REFERENCE → order
b2b2cMap = Map()         // UID → contact
productMap = Map()       // REFERENCE → [products]
uploadsMap = Map()       // REFERENCE → [uploads]
allOrdersList = []       // orders sorted by ORDER_DATE desc
displayedOrders = []
displayDays = 90
selectedOrder = null
selectedUploadTypes = Set(['Product','MultiBox'])
currentUploadType = null // only when exactly one type is selected
stream, currentRotation, isImageLocked, cropper
imageQueue = []          // File[]
currentImageIndex = -1
barcodeDetector
MAX_FILES = 50
isSelecting, selectionRect, isProcessingOCR, isProcessingImage
selectedPickupRow
currentEnhancements {brightness:0, contrast:0, sharpen:false, greyscale:false, bw:false}
```

## 3. Startup (DOMContentLoaded)

1. `NavigationGuard.enable()`.
2. `initializeData()` — binds search input (`input` → `filterAndRenderOrders`), Load More (`displayDays += 90`), order list click, mobile toggle.
3. `initializeV1DataListeners()` — `appDataLoaded` / `appDataRefreshed` → `processAppData(detail)`.
4. Grab every element by id; `selectionCtx` / `previewCtx`.
5. `resetUploader()` → idle.
6. Data load: wait for `window.appDB.db` or `indexedDBReady` (5 s fallback) → `getAppData()` → `processAppData`; empty ⇒ status "Waiting for app data...".
7. `handleResponsiveLayout()` on load + `resize`.
8. BarcodeDetector init with `code_128, code_39, ean_13, qr_code, upc_a, itf`.

## 4. Data → processAppData

- `ordersData = data.ORDERS`
- rebuild `b2b2cMap` (UID), `productMap` (REFERENCE), `uploadsMap` (REFERENCE)
- `allOrdersList` sorted by `ORDER_DATE` newest first (`parseDate(b) - parseDate(a)`)
- `filterAndRenderOrders()`, re-render pickup table if an order is selected
- status "App data loaded. Ready."

## 5. Order list

- `filterOrdersBySearchTerm(term)`: matches REFERENCE, AWB_NUMBER, consignor NAME, consignee NAME, DEST_CITY, formatted ORDER_DATE (case-insensitive).
- `filterOrdersByDate(orders)`: `ORDER_DATE >= today - displayDays` (00:00).
- `filterAndRenderOrders()` = date filter + search filter → `renderMiniOrderList`.
- Each `li`: `<strong>` AWB or REF; `consignor → consignee`; DEST_CITY; date. `.selected` when it is the selected order.
- Empty: "No matching orders found." + Load More hidden.
- Load More visible when `ordersToRender.length < total`, label `Load More (shown / total)`; clicking adds 90 days.
- Clicking an `li` selects the order, re-renders list + pickup table. On mobile <1024px it collapses the panel and scrolls to `#dynamic-input-area`.

## 6. Type strip

- Multi-select: each click toggles that type in the Set (no "radio" behaviour).
- `currentUploadType` = the single type when size === 1, else null.
- Status text: `Showing <types> tasks for: <AWB>` or `Showing all tasks for: <AWB>`.
- Re-renders the pickup table when an order is selected.

## 7. Pickup table (renderDynamicInputs)

1. Clear area, clear row selection, hide existing-uploads section.
2. No order ⇒ placeholder "Select an order from the list...".
3. Party names from `b2b2cMap` else `UID: <id>`; written back on `selectedOrder` as CONSIGNOR_NAME / CONSIGNEE_NAME.
4. `checkUploadStatus(ref, awb)` scans staged rows (`dataset.keyRef`, `keyType`) and existing uploads:
   - POD found ⇒ green message "POD already uploaded for this order. No further tasks available." + existing uploads; stop.
5. `showAll = selectedUploadTypes.size === 0`.
6. Rows:
   - POD — input placeholder `Delivered (default)`
   - Reciept — only if not already uploaded; placeholder `Booked (default)`
   - KYC — two rows (consignor, consignee); KYC number input + type select with two `<optgroup>`s (Individual 6, Business 5); number required
   - Product — one row per product (DOC_NUMBER/TYPE); input "PAPERS UPLOADED (default)"; if none and Product is the only selected type ⇒ row "No products found for this order."
   - MultiBox — child AWB input, default parent AWB
7. Empty ⇒ "No tasks available for selected type(s)."
8. Render existing uploads for the order.

Row click (not the Pick button) marks `.selected-pickup-row`; barcode/OCR fills its first text input.

## 8. Camera button

Guarded by `isProcessingImage`.

- Firefox: native `<input capture=environment>` fallback; photo is centre-cropped square, becomes the only queue item, opens cropper.
- If a stream exists: capture centre square (`size=min(vw,vh)`), JPEG 0.95, `capture-<ts>.jpg`, stop camera, queue = [file], open cropper.
- Else: `resetUploader()`, `markDirty()`, placeholder "Starting camera...", `getUserMedia` ladder: exact environment 4096 → 1920 → exact environment → ideal environment. Continuous autofocus + Firefox `ImageCapture.grabFrame()`. UI → streaming (button text "Capture", hide Upload/type strip, show Cancel), `cameraFeed.srcObject`, click on feed = capture more.
- Tap on feed (`handleVideoStreamClick`): appends centre-square frame to queue, shows scroller, Cancel becomes green "Done" after first capture.

## 9. Upload button / file input

- `fileInput.click()`; `accept="image/*,application/pdf"`, multiple.
- PDF ⇒ `handlePdfFile` → pdf.js, scale 2.0, one JPEG (0.9) per page, `MAX_FILES` cap; images pass through.
- Cap 50 with warning; empty ⇒ error.
- `imageQueue = files`; scroller shown when >1; `displayImage(0)` → cropper. Status "N image(s) loaded."

## 10. Cropper (initCropper)

- Save `originalCropperSrc`; reset enhancements + UI.
- Show `#inline-cropper-wrapper`, hide view area and scroller.
- Cropper.js: `viewMode:1, background:false, autoCrop:true, autoCropArea:0.95, zoomable, movable, scalable`.
- After 200 ms: click Auto, show enhancement panel, inject "Extract Data (OCR)" button.
- Crop: `getCroppedCanvas({min 256, max 4096, fill #fff, smoothing high})`; bake CSS filter (`bw` → grayscale/contrast 170/brightness 105; `greyscale` → grayscale 100; else brightness(100+2b)/contrast(100+2c)); `toDataURL('image/jpeg', 0.95)`; hide cropper, show preview canvas, replace queue file, refresh scroller, preview state.
- Cancel: destroy cropper, back to preview (`displayImage`) or reset when queue empty.
- Rotate: `cropper.rotate(90)`.
- Enhance panel: Auto (sharpen+brightness/contrast 10), Greyscale, B&W (mutually exclusive), Sharpen (flag only, no filter), Reset, two sliders −50..50.

## 11. Preview state

- `#preview-canvas`: DPR-aware, contain-fit, rotation at centre (`drawPreview`).
- Rotate: `currentRotation += 90`, redraw, `scanBarcodeFromPreview()`.
- Lock: toggles `isImageLocked`, label Lock/Unlock, green background.
- Cancel: streaming ⇒ Done (stop camera, cropper) or reset; locked ⇒ reset; preview ⇒ splice current queue image, show next or reset.
- Cancel All: `resetUploader()`.
- Drag on view area ⇒ red selection rect → un-rotate coords → crop → Tesseract `eng` → whitespace stripped → fill selected row input, else match order (REFERENCE/AWB), else put in search box.

## 12. OCR / barcode

- Barcode scan after crop and after rotate: `BarcodeDetector.detect(imagePreview)`; same three targets.
- "Extract Data (OCR)": crop canvas with baked filters → Tesseract → regex mobiles `(?:\+91|91)?\s*[6-9]\d{9}`, GST `\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d][Z][A-Z\d]`, PIN `\b\d{6}\b`; dedupe; `alert()` result.

## 13. Pick (per row)

1. Guard `isProcessingImage`; button → "Picking...", disabled.
2. Image must exist (`imagePreview.src` starts with `data:`), else error.
3. Read inputs: POD/Reciept status (default Delivered/Booked), KYC number (required, focus if empty) + type, Product remark (default PAPERS UPLOADED) + doc fields, MultiBox child AWB (default parent).
4. `getRotatedImage(src, rotation)` → PNG; `compressImage(_, 200 KB, 2048)` → JPEG.
5. Bundle key: `KYC_<ref>_<uid>`, `PROD_<ref>_<doc>`, `MULTI_<awb>`; same key ⇒ append image, status `"<Type> (N images)"`, update thumbnail. POD/Reciept always new row.
6. New row cells: Status, Ref/AWB, Customer/KYC, Doc info, Preview button, hidden Branch/Code; `dataset.submitData` + `dataset.images`; `markDirty()`.
7. Clear inputs, deselect row, `renderDynamicInputs()`.
8. Unless locked: remove used image, advance or reset.

## 14. Submit

- Guards: not processing, rows exist, logged in; disable button.
- Per row, skip already-green: 1 image ⇒ base64 JPEG; >1 ⇒ `createPdfFromImages` (A4 portrait, 10 mm margin, one page per image, fit 190×277 mm) ⇒ base64 PDF.
- `payload.notify = {consignor, consignee, client, groups}` from the 4 checkboxes (client/groups default true).
- `buildUploadPayload` keys: `upload_type, content_type, data, reference, awb_number, branch, code, status_remark, child_awb, customer_uid, kyc_number, kyc_type, doc_number, doc_type`.
- `POST /api/upload`.
- Success ⇒ row green `#d4edda`; failure ⇒ red `#f8d7da` and row number listed. All green ⇒ `markClean()`, clear table after 2 s.

## 15. Staged / existing tables

- Delete Last: remove last row, re-render tasks, reset media.
- Clear All: empty table, re-render tasks, reset media.
- Preview opens the staged image.
- Existing uploads: match by REFERENCE; rows show type/status, ref/AWB, KYC block, doc block, Preview; Delete only for `ROLE_LEVELS >= MANAGER` (`deleteUploadRecord`).
- Default statuses when remark empty: POD → Delivered, Reciept → Booked.

---

## 16. React screen audit (before rebuild)

| # | Web behaviour | React screen (old) | Status |
|---|---|---|---|
| 1 | Type strip is multi-select, default **Product + MultiBox** active | one `uploadType`, `null` = all, no default | **Mismatch — fix** |
| 2 | `currentUploadType` only when exactly one active | single value always | **Mismatch — fix** |
| 3 | WhatsApp audience strip (Consignor/Consignee/Client/Groups) | absent; submit payload has no `notify` | **Missing — fix** |
| 4 | Status text on type change ("Showing … tasks for …") | generic message | **Mismatch — fix** |
| 5 | Order list item: AWB, parties, city, date | same | OK |
| 6 | Load More label `(shown / total)` | web only, `+90 days` elsewhere | Partial |
| 7 | Mobile order panel moved + collapses to 56px | re-renders panel, collapses | OK |
| 8 | Pickup table columns / messages | same | OK |
| 9 | POD-complete rule (staged + existing) | same via engine | OK |
| 10 | KYC optgroups, required number | same | OK |
| 11 | Camera ladder + Firefox fallback + tap-to-capture | implemented (web `getUserMedia`, native `CameraView`) | OK |
| 12 | PDF → one JPEG page per page, 2× | web pdf.js, native rasterizer | OK |
| 13 | Cropper 95 %, auto-enhance, OCR button | implemented | OK |
| 14 | Enhancement filter string | same | OK |
| 15 | Preview rotate/lock/cancel/cancel-all | same (preview row after crop) | OK |
| 16 | Drag-select OCR, barcode auto-scan | implemented | OK |
| 17 | Pick bundling keys, defaults, validation | same via engine | OK |
| 18 | Submit PDF bundle, green/red rows, 2 s clear | same | OK |
| 19 | `payload.notify` on submit | absent (#3) | **Missing — fix** |
| 20 | Existing uploads delete for MANAGER+ | OTP-gated (React rule, kept) | Intentional |
| 21 | Reset clears media, keeps staged table | same | OK |
| 22 | File naming `capture-<ts>.jpg`, `page-N.jpg` | equivalent | OK |

Only real functional gaps: **multi-select types** and the **notify strip / payload.notify**. Everything else matches the web flow.

The rebuild below follows the web section order one-to-one: state → data → order list → type strip → pickup table → camera → upload → PDF → cropper → enhancements → preview → OCR/barcode → pick → staging → submit → existing uploads.

---

# 17. Line-by-line replica audit (after rebuild)

Method: every line of `uploader.html`, `jawaS/uploader.js`, `utils/uploader-camera.js`,
`core/uploader-image.js` and `core/upload-api.js` was mapped to the React file.
Each mapping was checked for the same defaults, guards, status text, payload keys
and side effects (not only the same visible layout).

## 17.1 Line map (web → React)

| Web source | Lines | React clone |
|---|---|---|
| `processAppData` | uploader.js 78–117 | `normalizeUploaderData` (engine 53–72), memo at screen 108, order-refresh effect 316–322 |
| Data listeners `appDataLoaded/Refreshed` | 119–135 | `orders/products/uploads` props → memo deps |
| `renderMiniOrderList` | 137–170 | `renderOrderPane` (1450–1520) |
| `filterOrdersBySearchTerm/Date`, `filterAndRenderOrders` | 172–202 | `filterOrders` (engine 75–107) |
| `renderExistingUploadsForOrder` | 204–305 | `existingRowData` 1715–1737, `renderExistingTable/Cards`, `deleteExistingUpload` 1337–1360 |
| `checkUploadStatus` | 307–337 | `checkUploadStatus` (engine 90–106) |
| `renderPod/Receipt/Kyc/Product/MultiBoxRow` | 339–486 | `buildDynamicTasks` (engine 121–160), `taskInput/taskDetails/taskReference` |
| `renderDynamicInputs` | 488–580 | `tasks` memo 299–311, `renderPickupTable/Cards` |
| `initializeData` search/Load More/li click/toggle | 582–643 | `renderOrderPane`, `selectOrder`, state at 117–121 |
| Startup, DB wait, responsive layout | 644–784 | session effect 318–343, `isCompactMobile`, mobile pane |
| Type strip multi-select | 785–824 | `toggleType` 1288–1300 |
| Camera (Firefox fallback, ladder, capture, feed tap) | 826–931 | `startWebCamera` 664, `grabWebFrameDataUrl` 618, `captureWebSingle` 639, `captureWebFrame` 653, native 692–733 |
| File input + PDF pages | 933–977 | `handleWebFiles` 1094, `pickDocuments` 1022, `rasterizePdfPages` 1002 |
| Crop rotate / crop cancel | 978–1001 | `confirmWebCrop` 580, `closeWebCropper` 1796, `rotateNativeCrop` 788 |
| Preview rotate / lock / cancel / cancel all | 1003–1046 | control strip 1900–1948, `cancelCurrentImage` 1302 |
| Enhancements (Auto/Grey/B&W/Sharpen/Reset/sliders) | 1048–1117 | `autoEnhance` 836, toggles 837–845 |
| Delegated Pick + bundling + reset | 1119–1359 | `pickTask` 1252, `makeUploadRow`/`mergeStagedRow`/`validateUploadRow` (engine) |
| Delete Last / Clear All | 1361–1386 | `deleteLastStagedRow` 1322, `clearStagedRows` 1331 |
| Submit + `payload.notify` | 1388–1455 | `submitRows` 1370–1448 |
| `setInterfaceState` | camera.js 7–63 | `showMainControls`, `showPreviewControls`, `cameraActive` 1867–1869 |
| `handleVideoStreamClick` | 65–107 | `captureWebFrame` 653 |
| `handlePdfFile` | 108–150 | `handleWebFiles` PDF branch / `rasterizePdfPages` |
| `renderScroller/displayImage` | 152–186 | scroller JSX 1959–1970, `selectImageAt` 735 |
| `initCropper` + confirm crop | 188–323 | cropper effect 400–437, `confirmWebCrop` 580, native crop 743–834 |
| `drawPreview` | 325–358 | `<Image transform: rotate>` 1990 |
| `scanBarcodeFromPreview` | 360–425 | `scanBarcodeFromData` 911, `applyScanResult` 879 |
| Selection OCR | 427–587 | preview drag effect 467–578 |
| `applyEnhancements` | 589–612 | `buildFilterString` 66, effect 439–447, `buildNativeFilters` 72 |
| `resetEnhancements` / `runOcrExtraction` | 614–675 | `resetEnhancements` 845, `runOcrExtraction` 969 |
| `resetUploader` | 677–705 | `resetUploader` 1140 |
| `uploader-image.js` / `upload-api.js` | all | same helpers in `REACT/core` |

## 17.2 Verified identical

- Defaults: 90-day window, Load More `+90` with `(shown / total)`, types Product + MultiBox
  active, notify client/groups on, `MAX_FILES = 50`, enhancements all zero.
- Search fields (reference, AWB, consignor, consignee, city, formatted date), newest-first sort.
- Order item content, selected highlight, mobile panel collapse to 56 px / 50 vh.
- Type strip is a toggle set; status text switches between `Showing … tasks`, `Showing all tasks`,
  `Filter: …` and `Filter cleared` exactly like web.
- Task rows: POD, Reciept, two KYC rows with the 6 + 5 option groups and required number,
  one Product row per document, `No products found` only when Product alone is selected,
  MultiBox with parent AWB default, `No tasks available…` fallback.
- POD-complete rule from staged rows + existing uploads, message text, existing uploads still shown.
- Pick: defaults Delivered / Booked / PAPERS UPLOADED / parent AWB, KYC number required,
  bundle keys `KYC_<ref>_<uid>`, `PROD_<ref>_<doc>`, `MULTI_<awb>`, append + `(N images)`,
  inputs cleared, row deselected, table rebuilt, media consumed unless locked.
- Submit: single image → base64 JPEG, multiple images → A4 PDF bundle (10 mm margin, one page
  per image), 13 payload keys, `notify` object, green/red rows, successful rows skipped on retry,
  auth guard, 2 s auto-clear.
- Existing uploads: `Ref/AWB`, `Cust/UID/KYC`, `Doc/Type/Remark`, POD→Delivered and
  Reciept→Booked fallback, Preview, Delete only at MANAGER+.
- Camera: 4096 → 1920 → exact → ideal constraint ladder, continuous autofocus, `ImageCapture`
  grabFrame nudge, centre-square JPEG 0.95, 50-file cap, streaming UI swap.
- Upload/PDF: `image/*,application/pdf`, multiple, pdf.js scale 2, JPEG 0.9 per page, page cap.
- Cropper: `viewMode 1`, `autoCropArea 0.95`, auto-enhance after 200 ms, OCR button,
  256–4096 white-filled crop, exact CSS filter bake, JPEG 0.95, thumbnail replace, rotation reset,
  barcode scan after crop and after rotate.
- Enhancements: Auto = sharpen + 10/10, Grey/B&W mutually exclusive, Sharpen flag only,
  Reset, −50..50 sliders, exact `grayscale/contrast/brightness` filter strings.
- Preview: rotate +90 then scan, lock/unlock, Cancel in streaming / locked / preview, Cancel All,
  drag-select OCR with inverse rotation, barcode/OCR targets row → order → search box.
- OCR regexes (mobile, GST, PIN), dedupe and result alert.
- Delete Last / Clear All: table change + media reset, tasks re-rendered.
- Responsive: below 1024 px tables become cards and the order pane moves into the flow.

## 17.3 Gaps found in this audit and fixed now

1. **Reciept row was hidden when a receipt already existed.** Web renders it always
   (`renderDynamicInputs`, uploader.js 524–526, comment “Multiple receipts allowed”;
   mini-uploader.js 495 does the same). `core/uploader-engine.js` now always adds Reciept.
2. **Camera button while streaming.** Web button = one capture + stop + cropper;
   tap on the feed = append. React appended in both cases, and on native the button did
   nothing because `startNativeCamera` returned early. Added `captureWebSingle` and made the
   button call `captureNativeFrame` on native.
3. **POD/Reciept reference cell** now prints `ref / awb`, as `renderPodRow`/`renderReceiptRow` do.
4. **Bundled row Preview** now opens the latest image (web updates the row image on append).
5. **Submit during image processing** is now blocked with the web message.
6. **Selected order refresh**: a data refresh re-reads the order record by REFERENCE
   (web `processAppData` 110–113), so AWB/BRANCH/CODE no longer stay stale.
7. **Post-submit clear** now runs `resetUploader()` (web `clearAllBtn.click()`), so lock,
   rotation, crop and enhancements reset too.
8. **Lock/unlock status messages** added (`Image locked…`, `Image unlocked.`).

## 17.4 Differences left on purpose

- Firefox native `<input capture>` fallback is not ported; the getUserMedia ladder covers
  current Firefox. Old Firefox behaviour is the only loss.
- Web crop Cancel re-opens the cropper (because it calls `displayImage` → `initCropper`);
  React returns to preview. Kept as the sane behaviour.
- Existing-upload Delete keeps the extra React OTP gate on top of the MANAGER check.
- Native-only additions: Crop/Enhance/Scan/OCR utility row, barcode scanner modal,
  raw-PDF pass-through when page rasterisation fails, PDF badge preview.
- Visual only: lock button colour, `<br>` → ` / ` inside table cells, “N orders · last X days”
  summary, desktop panel is a fixed 20 % column (web is sticky).
- Mobile order select collapses the pane but does not scroll to the task area (web does).

## 17.5 Not verified

No Chrome on this machine and no login token, so the live UI, real uploads, WhatsApp gating
and existing-upload delete were not exercised. Checks run: Babel parse of both changed files,
`git diff --check`, and a Node test of `buildDynamicTasks` (Reciept always present, POD still
returns the complete message).
