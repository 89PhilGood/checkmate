# CheckMate by PhilGood
A mobile-first PWA for checking products and comparing prices in Ukraine. Open the GitHub Pages HTTPS URL in Safari, use Share → Add to Home Screen, then permit the camera when scanning.

- On-device barcode and OCR (ZXing and Tesseract.js; their licenses and language data are included).
- Exact product lookup via Open Food Facts / Open Beauty Facts / Open Products Facts. Open Prices observations are separately dated history, not live offers.
- Daily catalog prices from the documented [Pereplata API](https://pereplata.com.ua/ai/openapi.json), fetched on request through the CheckMate API adapter. Network coverage and promotions are shown with timestamps; actual in-store price, stock, and delivery may differ.
- For a name search, choose and confirm an exact product/barcode before comparing. Manual online offers require a source and confirmation, and shipping may be entered manually. Analogues are separate.
- Photos and OCR stay on the device, as does purchase history. Barcode/name and selected city are sent to the documented data services only to perform the query. No account, private data or secrets are contained in this repository.

## Deployment
Serve these static files via GitHub Pages. Live data uses the separate CheckMate Worker backend with an exact allowlisted CORS origin. In a local environment the portal will display a clear fallback if its API is unavailable; external source prices are never fabricated.

## v0.3 camera-first
Take or import a photograph of the package and shelf label. OCR runs on the device, extracts likely name, quantity (including multipacks), and possible shelf price, and starts a public product search. Photo OCR and name lookup are not visual-image search, and name/packaging matches are never silently accepted. Confirm the candidate before exact EAN pricing. Unknown brands, package sizes and unreadable images require another photo, barcode or manual search. No image or history leaves the device.

## v0.4 difficult labels
The on-device OCR pipeline uses higher-resolution images and bounded enhanced-crop and dark-label passes when the first pass is weak. The photo controls rotate or enlarge the label, without uploading the image. Alternative OCR strings are suggestions only; fuzzy name matching ranks candidates and the exact pack/EAN still needs confirmation. Unreadable text or unsupported camera formats have explicit fallback instructions.

## v0.5 recognition cleanup
OCR now ranks plausible product-name tokens separately from noisy fragments and standalone numbers. A distinctive short name is offered as its own query, while longer product variants and the unmodified OCR text remain available for review. A visible search field lets the user correct the query directly by the catalog results. Candidate confirmation and source/packaging checks are unchanged. iPhone standalone status-bar handling avoids drawing content under the top status area.

## v0.6 catalog coverage and exact identity
The source sometimes provides a stable product page ID but no GTIN. Such candidates are retained and may be selected only after the user confirms the model and pack; the exact price query then uses the official product ID rather than an invented barcode. Name queries use bounded category and short-name variants, transliteration-aware brand comparison and pack/model ordering. Different sizes remain visually separate. A visible fallback provides search links and an optional Open Food Facts name-to-EAN identity lookup; its international records are not Ukrainian prices or confirmed availability.

Pereplata supplies current daily supermarket catalog prices, not every online shop or product category. Its documentation explicitly excludes alcohol and tobacco. If a product is not covered, the application cannot provide automatic verified prices.

## v0.7 separate product identity
If the local price catalog cannot find a matching product, CheckMate selects a likely open product metadata catalog automatically: Open Food Facts by full name, or Open Beauty Facts, Open Products Facts and Open Pet Food Facts by brand. The user can change the catalog and query. These are international, incomplete product records (name, package size, barcode and source), not Ukrainian prices or availability. A user-confirmed metadata card does not automatically trigger another price request. Verified price lookups still use Pereplata; that source excludes alcohol and tobacco. No result is labeled as a source-coverage issue, not a claim that the product is unavailable everywhere.

### 0.8 — interface languages
UA / RU / EN selector; interface and help are localized, with language saved on the device. OCR and product lookup remain independent of UI language; product titles, store names and source data retain the original wording.

### 0.9 — safe comparison and interrupted recognition
Manual offers are bound to the checked product identity and pack; old or edited cards cannot contribute to a verified savings calculation unless the user checks the source again. Changing a barcode, search or history entry cancels obsolete recognition and price requests. Catalog price savings are excluded if the confirmed product name/brand was edited.

### 0.12 — Smart basket
Add an exact, unedited, confirmed catalogue pack from the price results. The basket counts packs, retains product identity and city locally, and compares each chain’s sum only using current-day exact catalogue prices. Different-city and old snapshots are excluded; failed refreshes invalidate older snapshots. Incomplete totals are shown separately with missing products and cannot rank as the best complete basket. Amounts exclude delivery; promotion terms, stock and checkout prices remain unconfirmed. Refresh deliberately requests each product identifier and city through the existing Pereplata adapter. No photo or account is required; the basket can be cleared independently from scan history.

### 0.13 — Basket navigation polish
Basket counts use short, localized labels. “Add another item” starts a fresh scan in the basket city; an unchanged exact item already represented in the basket needs no additional prompt. Any unrelated or edited draft, photo, manually entered shelf price or offer still requires confirmation before clearing; cancelling preserves the draft and basket. The basket itself is never cleared by starting a new scan.

## v20 GS1 retail 2D codes
The camera and photo scanner accept GS1 Digital Link QR and structured GS1 DataMatrix codes. Validated GTINs go through the existing exact-product lookup; supported batch and expiry fields are shown locally only and are never sent to price services. Non-product QR codes are ignored. The app never opens a decoded URL. Existing EAN/UPC fallback remains available.

## v21 catalog freshness

Catalog prices must have a valid source retrieval timestamp on the current Kyiv calendar day, in addition to the source's current-day flag. On date rollover the last snapshot is shown as unconfirmed, not a current price; stale quotes cannot enter basket totals. Old basket snapshots without provenance are cleared once without removing products or quantities. Refresh is manual and uses the free catalog; midnight never starts additional marketplace queries.

## v22 source-language display

Known Ukrainian source date/city captions and regional price notes are localized in the selected interface language. Unknown source wording remains unchanged and raw metadata stays available on the label. Package counts use the correct singular/plural forms in all three languages. No price, identity, freshness or regional comparison rules change.

## v23 photo status recovery

An edited/cleared invalid barcode no longer leaves its validation warning on the next photo. A new gallery capture replaces the matched-product status with explicitly unconfirmed name/package guidance. OCR reports that extraction finished and asks for confirmation while the separate catalogue status owns network progress and outcomes; an OCR-only suggestion never becomes an exact product or price match. English, Ukrainian and Russian strings are included. The synthetic LUMIVERA fixture exercises real bundled OCR on Chromium and deterministic candidate/empty/unavailable catalogues, without external or paid providers.

## v24 discount evidence and local price history
The 30-day panel separates dated Open Prices observations by exact GTIN, catalogue package and physical location. Conflicting days are excluded; three distinct prior ordinary-price days and a same-day unambiguous promotion are needed for an assessment. Bars are discrete observations, never interpolated. The result is a comparison, not proof of deception. Open Prices data are credited (ODbL).

Because Ukrainian public observations can be sparse, the panel also records already-fetched, fresh, exact-barcode and same-package Pereplata catalogue prices locally on the device; city and retailer are separate groups, not physical shop observations. Regional, national, stale, conflicting or other-package quotes are excluded. The catalogue series compares today's recorded quote against a median of prior observed daily quotes, not against a claimed regular price. No additional API calls, account, upload or paid service; retention is 30 days and at most 2,000 points. New installs need enough history before showing a comparison. User-facing amounts remain separate from the verified current-price/basket logic.
