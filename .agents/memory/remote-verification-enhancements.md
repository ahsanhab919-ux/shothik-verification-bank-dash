---
name: Remote Verification Enhancements
description: Planned enhancements to the remote self-serve address verification flow beyond GPS + house photo — no hardware required.
---

# Remote Verification Enhancements — Roadmap

These are practical enhancements to the existing remote portal (GPS + house photo) that require no specialized hardware and no bank field visit. Each is independent and can be built separately.

---

## 1. Reverse Geocoding — District Match Check (High Priority)
**What:** After the customer submits GPS coordinates, call OpenStreetMap's Nominatim API (free, no key needed) server-side to resolve coordinates into a district/division name. Compare against the district text in `claimedAddress`.

**Integration:** In `POST /api/cases` handler in `artifacts/api-server/src/routes/cases.ts`, after computing the GPS layer score, call `https://nominatim.openstreetmap.org/reverse?lat=X&lon=Y&format=json`. Extract `address.county` or `address.state_district`. If it matches the claimed district → boost score; if mismatched → flag as review.

**Important:** Nominatim requires a `User-Agent` header identifying the app (e.g., `Shothik-Verification/1.0`). Rate limit: 1 req/sec max.

---

## 2. WiFi Connection Anchor (No Hardware Needed)
**What:** On the customer portal, read `navigator.connection.type` during the verification step. If `type === 'wifi'`, it's a soft signal the applicant is at a fixed location (home/office) rather than mobile. Record this in `layerScores.wifi` as a soft pass (score ~40) to distinguish "applied from home WiFi" vs "applied from cellular data while traveling."

**Limitation:** Confirms WiFi vs cellular — does NOT reveal SSID in a browser. SSID would require a native app.

---

## 3. NID Cross-Match via PORICHOY API (High Value)
**What:** Bangladesh's official PORICHOY identity verification service (porichoy.gov.bd) provides a REST API to validate NID number, name, date of birth, and registered address in real time.

**Integration:** New route or middleware in `api-server`. On case creation, call PORICHOY with `nidNumber` + `applicantName`. If name matches NID records → identity confirmed. If PORICHOY address district matches `claimedAddress` district → address plausibility confirmed.

**Requires:** PORICHOY API key (bank must register with Bangladesh Election Commission). Store key as `PORICHOY_API_KEY` env secret.

**Layer score:** `layerScores.nid` — contributes most heavily to overall trustScore.

---

## 4. Utility Bill OCR Upload (Medium Value)
**What:** Add an optional document upload step in the customer portal where the applicant photographs a utility bill (DESCO electricity, WASA water, TITAS gas). Extract address text via OCR and compare against claimed address.

**Integration:** Use a free OCR API (Tesseract.js client-side, or Google Vision if a key is available). Parse the bill for district/upazila. Add `layerScores.utilityBill` layer.

**Storage:** Photo stored same as premises photo (currently base64 → future: object storage).

---

## 5. Move Photos to Object Storage (Tech Debt)
**What:** Premises photos and utility bill images are currently stored as base64 text in the `premises_photo_url` column in PostgreSQL. A compressed JPEG can be 100–400KB base64 — this will slow down case list queries as volume grows.

**Fix:** Use Replit Object Storage (App Storage skill) to store photos. Save only the object URL in the DB column. Use the `object-storage` skill when implementing.

---

## 6. Video Liveness Check (Future)
**What:** Instead of a static house photo, ask the applicant to record a 5-second video panning around the premises. This makes spoofing harder (can't just upload a Google Maps screenshot). Extract a frame for officer review.

**Implementation:** `getUserMedia` with `{ video: true }` and `MediaRecorder` API. Record 5s, upload as video file to object storage.

---

## Priority Order
1. Reverse geocoding (free, high signal, quick to build)
2. PORICHOY NID cross-match (requires API key from bank, highest verification value)
3. WiFi connection type anchor (trivial to add)
4. Move photos to object storage (tech debt, needed before production scale)
5. Utility bill OCR (medium complexity, good corroboration)
6. Video liveness (future, higher bar for fraud prevention)
