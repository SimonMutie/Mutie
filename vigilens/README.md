# Vigilens — Duty of Care for The Lens

Vigilens keeps field staff in contact through internet shutdowns. It handles check-ins, SOS, a team board and field incident reports. **The Lens is its console**: duty officers work in Lens → **Duty of Care**, and field incident reports flow into the Lens incident review queue.

```
 field phone (Vigilens app, offline-first PWA)
   │  every message is a short encrypted code (VG1. status · VGB. board note · VGI. incident report)
   ├── internet ───────────────────────────────┐
   ├── SMS (Africa's Talking) ─────────────────┤
   ├── LoRa mesh → base gateway → Iridium/VSAT ┤──► vigilens Worker + its own D1 database
   ├── satellite messenger email ──────────────┤        │  (staff, positions, SOS history: never in the Lens DB)
   └── voice/radio → typed in by duty officer ─┘        │
                                                         ▼
                        The Lens Worker  ── /api/duty-of-care/* (signed-in Lens users, per organisation)
                                         ── every 5 min: field reports → incident review queue (pending)
                                                         SOS / help / missed / reports → notification bell
                        The Lens frontend ── Duty of Care view (live map, near-escalation alerts, reports,
                                                         team board, staff, alerts, settings)
                                         ── "Our staff" layer on Live OSINT (globe and flat map)
```

## Channels

| Route | Works when | How |
|---|---|---|
| Internet | data is up | automatic |
| SMS | data cut, cell network up | the app opens the SMS composer; basic phones text `SAFE`/`HELP`/`SOS` (`SALAMA`/`MSAADA`) |
| LoRa mesh + satellite | total shutdown, near a base | phone ↔ Meshtastic radio over Bluetooth (Android Chrome) or sharing into the Meshtastic app; the base gateway relays |
| Vigilens Sat Link | total shutdown, anywhere with open sky | phone ↔ pocket Iridium box over Bluetooth (Android app or Chrome); see `satlink/` |
| Satellite messenger | total shutdown, anywhere | the code is shared to inReach or a sat phone and emailed to HQ |
| Voice / radio | everything else | the code is read out; the duty officer enters it under Duty of Care → Settings |

HQ accepts the same code from several routes and counts it once.

## Field incident reports

On the phone, **Report** codes an incident in the Afrilens codebook (Sector → Operation → Tactic, carried offline in `shared/codebook.json`), with the actor, killed/injured/kidnapped, when it happened, a short note and GPS. Each report is ≤140 bytes and encrypted with the phone's key. On arrival:
- it shows under Duty of Care → Field reports;
- duty officers get an SMS when there are casualties or kidnappings, or when the sector is AOG;
- within 5 minutes The Lens stages it in **Trends & Patterns → incident review** as a pending row (source "Vigilens field report"). It reaches the incident database only after an analyst checks it. Reports from client organisations are staged too, labelled with the organisation.

After the codebook changes, run `node vigilens/scripts/build-codebook.mjs` and redeploy the field app.

## Security

- Each phone has its own key. Status codes and reports are AES-128-CTR encrypted with a 32-bit HMAC tag. Board notes use the organisation key. Forged or altered codes are rejected.
- Only The Lens can call the console routes, using the shared `LENS_LINK_KEY` and the signed-in person. Lens admins see every organisation. A client's logins see only their own organisation, which is created on first use. Viewer logins can't change anything. Nothing is reachable from a published Lens link.
- **New code** revokes a lost or seized phone at once.

## Deploy (all from this repo)

1. **D1:** Cloudflare dashboard → Storage & Databases → D1 → create `vigilens`. Put its id in `vigilens/backend/wrangler.toml`. Tables create themselves on first use.
2. **Worker:** Workers & Pages → Create → Import a repository → this repo. Root directory `vigilens/backend`, deploy command `npx wrangler deploy`, production branch the Lens's live branch.
3. **Secrets on `vigilens`:** `LENS_LINK_KEY` (a long random string), `INGEST_KEY`, `GATEWAY_TOKEN`, plus `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER` for SMS and `ROCKBLOCK_USER`, `ROCKBLOCK_PASS` for satellite (optional; without them outgoing messages are logged, not sent). Vars: `SMS_NUMBER`, `INGEST_EMAIL`, `GATEWAY_IMEIS`, `AT_SANDBOX`.
4. **Link The Lens:** on the Lens Worker (`mutie`), set the secret `VIGILENS_LINK_KEY` to the same value as `LENS_LINK_KEY`. Then uncomment the `[[services]]` binding at the end of `crisis-monitor/backend/wrangler.toml`, or set `VIGILENS_URL`. Until then, Duty of Care says it isn't connected and the rest of the Lens is unaffected.
5. **Field app:** Pages → Create → Connect to Git → this repo. Root `vigilens/web`, build `npm ci && npm run build`, output `dist`, env `VITE_API_URL=https://vigilens.<subdomain>.workers.dev`. Staff open it and choose **Add to Home Screen**.
6. **Inbound webhooks:**
   - Africa's Talking incoming SMS: `https://…/api/ingest/sms?key=<INGEST_KEY>`
   - RockBLOCK delivery: `https://…/api/ingest/iridium?key=<INGEST_KEY>`
   - Email Routing: send `INGEST_EMAIL` to the `vigilens` Worker.
7. **Gateways:** see `gateway/` (a Raspberry Pi with a Meshtastic node and an optional RockBLOCK 9603).
8. **Personal satellite links:** see `satlink/` (ESP32 + RockBLOCK 9603 the phone links to over Bluetooth; put its IMEI on the person's record).

## Run locally

```bash
cd vigilens/backend && npm ci && cp .dev.vars.example .dev.vars && npm run dev   # :8787
node --experimental-strip-types test/seed.ts      # sample Kenya staff
node --experimental-strip-types test/e2e.ts       # end-to-end: every channel, board, reports, Lens link
node --experimental-strip-types ../shared/codec.test.ts
cd ../web && npm ci && npm run dev                # field app on :5173 (proxies /api to :8787)
```

The Lens side is covered by `crisis-monitor/backend/test/dutyOfCare.e2e.test.ts`.

## Before going live in Kenya

- Check LoRa (868 MHz) type approval and any satellite terminal rules with the Communications Authority of Kenya.
- Rehearse a shutdown at one base, for example Garissa: switch the internet off on purpose.
- iOS: everything works except Bluetooth to the radio, so iPhone users share codes into the Meshtastic app. A native wrapper would close that gap.
