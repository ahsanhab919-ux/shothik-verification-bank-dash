---
name: RuView Field Agent Kit
description: Future plan for using WiFi CSI sensing (RuView) in bank field officer visits for physical address verification — not for the remote portal.
---

# RuView Field Agent Kit — Future Plan

**Why:** A bank may eventually require a physical field officer to visit the claimed address before approving higher-risk or higher-value loan applications. RuView (github.com/ruvnet/wifi-densepose, 75.8k stars, active June 2026) is a credible WiFi CSI sensing system that could confirm someone is physically present inside a building without the officer needing to enter — useful for safety and privacy.

**How it would work:**
1. Field officer arrives at the claimed address carrying a small kit (2–3 ESP32-S3 boards, ~$27 total hardware).
2. Boards form a mesh outside/near the building and read CSI across 56 subcarriers per link.
3. RuView's pretrained model (Hugging Face: `ruvnet/wifi-densepose-pretrained`) detects presence, breathing rate, and rough body pose.
4. Officer logs the result through a new "Field Visit" tab in the bank dashboard — recording: visit timestamp, GPS of the visit, presence confirmed (true/false), officer notes.
5. Result is appended to the case's `agentNotes` and contributes to `layerScores.fieldVisit`.

**What this is NOT:**
- Not for the remote self-service customer portal — customers don't have ESP32 hardware.
- Not a replacement for GPS + house photo (those stay as the remote self-serve layer).

**When to build it:**
- Only when a bank client specifically requests a field visit workflow.
- Requires a new "Field Visit" case status, a mobile-friendly dashboard view for officers in the field, and integration with the ESP32 firmware API endpoint.

**Key integration points in current codebase:**
- `layerScores` JSONB column on `cases` table already supports adding a `fieldVisit` layer — no schema change needed.
- `agentNotes` array can hold the visit record with `agent: "FIELD_OFFICER"`.
- The bank dashboard case-detail page already renders all `layerScores` dynamically — a new fieldVisit layer would appear automatically.
- Would need: a new `POST /api/cases/:id/field-visit` route; a mobile-responsive view in the dashboard; an Expo companion app for field officers may be preferable to a web view.

**Hardware BOM (per field kit):**
- 3× ESP32-S3 DevKit (~$9 each) = ~$27
- Small USB power bank for each board
- Total kit cost: ~$50–$80
