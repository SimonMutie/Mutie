# Vigilens Sat Link

A pocket box that lets the Vigilens app reach HQ from anywhere on earth with a view of the sky. There is no
internet, mobile network or distance limit.

The phone talks to the box over Bluetooth, as it does with a LoRa radio. The box sends the person's check-ins, SOS
and incident reports over the Iridium satellite network. Iridium covers the whole planet, poles included. Alerts,
roll calls and team notes from HQ come back the same way and ring in the app.

```
phone ──Bluetooth──▶ Sat Link (ESP32 + RockBLOCK 9603) ──Iridium──▶ RockBLOCK ──webhook──▶ Vigilens ──▶ Lens Duty of Care
phone ◀──────────────────────────────────── alerts, roll calls, notes ◀──────────────────────────── HQ
```

## What it carries

- **Check-ins and SOS.** They go at once when there is no internet. An SOS still also goes over the radio and the
  "Send another way" sheet.
- **Incident reports.** The text of the report goes by satellite. Photos, videos and voice notes wait on the phone
  for the internet, because they are too large for satellite messages.
- **Team-board notes do not go by satellite.** This saves message credits. Notes travel between nearby phones and
  over LoRa radios instead.

The box never sees anything readable. The app encrypts and signs every code before handing it over, so the box
needs no keys. Codes wait in the box's memory until they are sent: a closed sky or a flat phone loses nothing.
Several codes share one satellite message of up to 340 bytes, which saves credits.

## Parts

Prices are rough, in US dollars.

| Part | Notes | Approx. |
|---|---|---|
| RockBLOCK 9603 (Ground Control) | Iridium SBD modem with antenna | 270–300 |
| ESP32 board with battery charger | e.g. Adafruit HUZZAH32 Feather or LILYGO T-Display | 15–25 |
| 3.7 V LiPo, 2000 mAh or more | Satellite transmissions draw up to ~0.5 A in short bursts | 10–15 |
| Small enclosure, switch, USB-C lead | The antenna side must face the sky | 10 |

You also need a RockBLOCK line rental (a monthly fee per box) and message credits. Each satellite message of up to
50 bytes uses one credit. A check-in fits in one.

Ready-made Iridium messengers are an alternative if you would rather not build boxes. Garmin inReach, ZOLEO and
Iridium GO! can already carry Vigilens codes: share the code to the device's app and address it to the
organisation's ingest email. That route is shown in the app under "Routes on this phone".

## Wiring

| RockBLOCK 9603 | ESP32 |
|---|---|
| TXD | GPIO16 (RX2) |
| RXD | GPIO17 (TX2) |
| 5V | 5V / USB |
| GND | GND |
| OnOff (sleep) | GPIO4 |
| NetAv (optional) | GPIO5 |

## Build and flash

1. Install Arduino IDE 2. Under Boards Manager, add the **esp32** package by Espressif (version 3.x).
2. Open `vigilens_satlink.ino` and choose your ESP32 board and port.
3. Upload. No other libraries are needed.
4. The box advertises over Bluetooth as **Vigilens Sat**. To tell several boxes apart, change `DEVICE_NAME` before
   flashing each one.

You can change these settings at the top of the sketch:

| Setting | Default | What it does |
|---|---|---|
| `MAILBOX_EVERY_MS` | 30 minutes | How often the box looks for messages from HQ. Each check uses a credit only when a message is waiting. |
| `BATCH_WAIT_MS` | 20 s | How long the box waits to batch codes together. Check-ins and SOS skip the wait. |

## Set up in Vigilens

1. **RockBLOCK account.** Register the modem. Set its delivery webhook to
   `https://<your-vigilens>/api/ingest/iridium?key=<INGEST_KEY>`, method POST.
2. **Person's record.** In the Lens Duty of Care console, open the person and put the modem's IMEI in
   **Satellite IMEI**. The IMEI is printed on the modem, and the app also shows it once linked. HQ alerts, roll
   calls and team notes then go to that box by satellite as well as by the other routes.
3. **The phone.** Open Vigilens, go to the **Team board** tab and tap **Link satellite**. The Android app finds the
   box itself. In Chrome, pick it from the Bluetooth list. Keep the box within a few metres of the phone.
4. **Test it.** Take the box outside with open sky, switch the phone to flight mode with Bluetooth on, and send an
   "I'm OK" check-in. The duty officer should see it within a minute or two, marked as coming by satellite.

The backend needs `ROCKBLOCK_USER` and `ROCKBLOCK_PASS` set for messages to go from HQ to the box. Without them,
HQ-to-box messages are only logged.

## In the field

- **Sky view.** The box needs open sky. It works in a vehicle near a window, but not indoors under concrete or in
  deep valleys or forest. The app shows the signal from 0 to 5, and messages wait until the box sees a satellite.
- **Sending time.** A message usually goes in 20–60 seconds once the box sees a satellite. If it fails, the box
  tries again after 1, 2 and 4 minutes, then every 15 minutes.
- **Messages from HQ.** The box checks for them every 30 minutes. You can also tap **Check for HQ messages**, which
  is worth doing after an SOS.

## Cautions

- **Laws and permits.** Some countries restrict or ban personal satellite terminals, or require a permit to import
  or use them. Check before you deploy, and carry the paperwork.
- **Being detected.** Iridium transmissions can be detected and located by a capable adversary while the box is
  transmitting. Where that is a risk, keep messages few and short. Don't leave the box running at a safe house, and
  agree how it will be used with the security focal point.
- **Testing.** Test each box before deployment, then once a month.
- **Status.** The firmware and the app's Android link have not yet been run on real hardware. Test a first box
  end-to-end, as in step 4 above, before ordering more.
