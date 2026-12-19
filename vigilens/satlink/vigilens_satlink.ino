/*
 * Vigilens Sat Link — a pocket satellite bridge for the Vigilens app.
 *
 * The phone talks to this box over Bluetooth Low Energy; the box talks to the Iridium satellite network through a
 * RockBLOCK 9603 modem. Iridium covers the whole planet, poles included, so a check-in or an SOS gets to HQ from
 * anywhere with a view of the sky — no internet, no mobile network, no distance limit.
 *
 * Hardware (about USD 300–350 in parts, plus Iridium line rental and message credits from the RockBLOCK provider):
 *   - an ESP32 board with a battery charger, e.g. LILYGO T-Display, Adafruit HUZZAH32 Feather, or any ESP32-DevKit
 *   - a RockBLOCK 9603 (Ground Control), on the ESP32's second serial port, 19200 baud
 *   - a 3.7 V LiPo battery (2000 mAh or more: a satellite transmission draws up to ~0.5 A in short bursts)
 *
 * Wiring (RockBLOCK 9603 "RockBLOCK" header → ESP32):
 *   RockBLOCK TXD → GPIO16 (RX2)     RockBLOCK RXD → GPIO17 (TX2)
 *   RockBLOCK 5V  → 5V / USB         RockBLOCK GND → GND
 *   RockBLOCK SLEEP (OnOff) → GPIO4 (HIGH = on)   RockBLOCK NetAv → GPIO5 (optional: high when a satellite is in view)
 *
 * Build: Arduino IDE 2 with the "esp32" boards package (Espressif) 3.x. No other libraries are needed.
 *
 * Bluetooth protocol (the Nordic UART service layout, so generic BLE tools can talk to it too):
 *   service 6e400001-b5a3-f393-e0a9-e50e24dcca9e
 *   write   6e400002-…  phone → box, UTF-8 lines ending "\n" (a long line may arrive in several writes)
 *   notify  6e400003-…  box → phone, UTF-8 lines ending "\n"
 *
 *   phone → box                              box → phone
 *   SEND <codes>     queue Vigilens codes    QUEUED <n waiting>
 *   STATUS           ask for a status line   STATUS queued=<n> signal=<0-5> sent=<total> imei=<imei> last=<result>
 *   CHECK            check the mailbox now   SENT <n codes>                one satellite message went out
 *                                            MT <text>                     a message from HQ (alert, roll call, note)
 *                                            ERR <reason>
 *
 * The box only ever carries Vigilens codes, which the app has already encrypted and signed; it never sees anything
 * readable and needs no keys. Codes wait in flash until they are sent, so a flat battery or a closed sky loses
 * nothing: they go when the box next sees a satellite. Several codes travel in one satellite message (up to 340
 * bytes), which saves credits.
 *
 * Register the modem's IMEI on the person's record in the Vigilens console ("Satellite IMEI"), and point the
 * RockBLOCK delivery webhook at  https://<vigilens>/api/ingest/iridium?key=<INGEST_KEY>  so HQ receives what it sends.
 */

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <Preferences.h>

// ── Settings ─────────────────────────────────────────────────────────────────────────────────────────────────────
static const char *DEVICE_NAME = "Vigilens Sat";
static const int PIN_SLEEP = 4;      // RockBLOCK OnOff: HIGH keeps the modem on
static const int PIN_NETAV = 5;      // RockBLOCK network available (optional)
static const int PIN_RX = 16, PIN_TX = 17;
static const uint32_t MAILBOX_EVERY_MS = 30UL * 60 * 1000;  // look for HQ messages every 30 minutes
static const uint32_t BATCH_WAIT_MS = 20UL * 1000;           // wait this long for more codes before sending
static const size_t SBD_MAX = 340;                            // one Iridium SBD message (9603)
static const size_t QUEUE_MAX = 3000;                         // bytes of codes kept in flash

#define SVC "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define RXC "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
#define TXC "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

HardwareSerial Modem(2);
Preferences store;
BLECharacteristic *tx = nullptr;
bool phoneConnected = false;
String rxLine;           // what the phone is writing
String queue;            // codes waiting, separated by spaces
String lastResult = "none";
String imei = "";
int signalBars = -1;
uint32_t sentTotal = 0, lastQueued = 0, lastMailbox = 0, backoffUntil = 0, backoffMs = 60000;
volatile bool wantStatus = false, wantCheck = false;
String pendingSend;      // a SEND line handed from the BLE task to the main loop

// ── Talking to the phone ─────────────────────────────────────────────────────────────────────────────────────────
void notifyLine(const String &s) {
  if (!tx || !phoneConnected) return;
  String line = s + "\n";
  // BLE notifications are small: send in 160-byte pieces; the app joins them at the newline.
  for (size_t i = 0; i < line.length(); i += 160) {
    String part = line.substring(i, min((size_t)line.length(), i + 160));
    tx->setValue((uint8_t *)part.c_str(), part.length());
    tx->notify();
    delay(8);
  }
}

void saveQueue() { store.putString("q", queue); store.putUInt("sent", sentTotal); }

void addCodes(String codes) {
  codes.trim();
  if (!codes.length()) return;
  // Keep only Vigilens codes (they start "VG"), each once.
  int start = 0;
  while (start < (int)codes.length()) {
    int sp = codes.indexOf(' ', start);
    if (sp < 0) sp = codes.length();
    String c = codes.substring(start, sp);
    start = sp + 1;
    if (!c.startsWith("VG") || c.length() > SBD_MAX) continue;
    if (queue.indexOf(c) >= 0) continue;
    if (queue.length() + c.length() + 1 > QUEUE_MAX) { notifyLine("ERR queue full"); break; }
    queue += (queue.length() ? " " : "") + c;
  }
  saveQueue();
  lastQueued = millis();
  notifyLine("QUEUED " + String(countCodes()));
}

int countCodes() {
  if (!queue.length()) return 0;
  int n = 1;
  for (char ch : queue) if (ch == ' ') n++;
  return n;
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { phoneConnected = true; wantStatus = true; }
  void onDisconnect(BLEServer *s) override { phoneConnected = false; s->getAdvertising()->start(); }
};

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    String v = c->getValue();
    rxLine += v;
    int nl;
    while ((nl = rxLine.indexOf('\n')) >= 0) {
      String line = rxLine.substring(0, nl);
      rxLine = rxLine.substring(nl + 1);
      line.trim();
      if (line.startsWith("SEND ")) pendingSend += " " + line.substring(5);
      else if (line == "STATUS") wantStatus = true;
      else if (line == "CHECK") wantCheck = true;
    }
    if (rxLine.length() > 2000) rxLine = "";
  }
};

// ── Talking to the modem (Iridium ISU AT commands) ───────────────────────────────────────────────────────────────
String at(const String &cmd, uint32_t waitMs = 2000, const char *until = "OK") {
  while (Modem.available()) Modem.read();
  Modem.print(cmd + "\r");
  String r;
  uint32_t t0 = millis();
  while (millis() - t0 < waitMs) {
    while (Modem.available()) r += (char)Modem.read();
    if (r.indexOf(until) >= 0 || r.indexOf("ERROR") >= 0) break;
    delay(10);
  }
  return r;
}

int readSignal() {
  String r = at("AT+CSQ", 10000);
  int i = r.indexOf("+CSQ:");
  return i >= 0 ? r.substring(i + 5).toInt() : -1;
}

/** Puts a binary MO message in the modem's buffer: AT+SBDWB=<len>, READY, bytes, 2-byte checksum, result 0. */
bool writeBinary(const String &msg) {
  String r = at("AT+SBDWB=" + String(msg.length()), 3000, "READY");
  if (r.indexOf("READY") < 0) return false;
  uint16_t sum = 0;
  for (size_t i = 0; i < msg.length(); i++) { Modem.write((uint8_t)msg[i]); sum += (uint8_t)msg[i]; }
  Modem.write((uint8_t)(sum >> 8));
  Modem.write((uint8_t)(sum & 0xff));
  String ok;
  uint32_t t0 = millis();
  while (millis() - t0 < 3000) { while (Modem.available()) ok += (char)Modem.read(); if (ok.indexOf("OK") >= 0) break; delay(10); }
  int z = ok.indexOf('0');
  return z >= 0 && ok.indexOf("OK") >= 0;
}

/** One satellite session: sends what is in the MO buffer (if any) and collects one waiting MT message. */
bool session(const String *mo, int *moStatus) {
  if (mo) { if (!writeBinary(*mo)) { lastResult = "modem write failed"; return false; } }
  else at("AT+SBDD0");  // clear the MO buffer: a mailbox check only
  String r = at("AT+SBDIX", 90000, "+SBDIX:");
  delay(200);
  while (Modem.available()) r += (char)Modem.read();
  int i = r.indexOf("+SBDIX:");
  if (i < 0) { lastResult = "no answer from the modem"; return false; }
  // +SBDIX: <MO status>, <MOMSN>, <MT status>, <MTMSN>, <MT length>, <MT queued>
  int v[6] = {0};
  String s = r.substring(i + 7);
  for (int k = 0; k < 6; k++) { s.trim(); v[k] = s.toInt(); int c = s.indexOf(','); if (c < 0) break; s = s.substring(c + 1); }
  *moStatus = v[0];
  if (v[2] == 1) {  // an MT message from HQ is waiting in the modem
    String t = at("AT+SBDRT", 5000);
    int p = t.indexOf("+SBDRT:");
    if (p >= 0) {
      String text = t.substring(p + 7);
      int ok = text.lastIndexOf("OK");
      if (ok > 0) text = text.substring(0, ok);
      text.trim();
      if (text.length()) notifyLine("MT " + text);
    }
  }
  lastMailbox = millis();
  return v[0] <= 4;  // 0–4: the MO message was sent
}

/** Sends as many queued codes as fit in one 340-byte message. */
void sendBatch() {
  String batch;
  int n = 0, start = 0;
  while (start < (int)queue.length()) {
    int sp = queue.indexOf(' ', start);
    if (sp < 0) sp = queue.length();
    String c = queue.substring(start, sp);
    if (batch.length() + c.length() + (batch.length() ? 1 : 0) > SBD_MAX) break;
    batch += (batch.length() ? " " : "") + c;
    n++;
    start = sp + 1;
  }
  if (!n) return;
  signalBars = readSignal();
  if (signalBars < 1) { lastResult = "no satellite in view"; notifyLine("STATUS queued=" + String(countCodes()) + " signal=0 sent=" + String(sentTotal) + " imei=" + imei + " last=" + lastResult); return; }
  int mo = 99;
  if (session(&batch, &mo)) {
    queue = queue.substring(min((int)queue.length(), start));
    queue.trim();
    sentTotal += n;
    saveQueue();
    backoffMs = 60000;
    lastResult = "sent " + String(n);
    notifyLine("SENT " + String(n));
  } else {
    lastResult = "satellite session failed (" + String(mo) + ")";
    backoffUntil = millis() + backoffMs;
    backoffMs = min<uint32_t>(backoffMs * 2, 15UL * 60 * 1000);  // 1, 2, 4 … up to 15 minutes between tries
    notifyLine("ERR " + lastResult);
  }
}

// ── Setup and loop ───────────────────────────────────────────────────────────────────────────────────────────────
void setup() {
  pinMode(PIN_SLEEP, OUTPUT);
  digitalWrite(PIN_SLEEP, HIGH);
  pinMode(PIN_NETAV, INPUT);
  Modem.begin(19200, SERIAL_8N1, PIN_RX, PIN_TX);
  store.begin("vgsat", false);
  queue = store.getString("q", "");
  sentTotal = store.getUInt("sent", 0);

  delay(2000);
  at("AT&K0");  // no flow control
  String r = at("AT+CGSN", 3000);
  for (char ch : r) if (isDigit(ch)) imei += ch;
  imei = imei.substring(0, 15);

  BLEDevice::init(DEVICE_NAME);
  BLEDevice::setMTU(185);
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  BLEService *svc = server->createService(SVC);
  tx = svc->createCharacteristic(TXC, BLECharacteristic::PROPERTY_NOTIFY);
  tx->addDescriptor(new BLE2902());
  BLECharacteristic *rx = svc->createCharacteristic(RXC, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rx->setCallbacks(new RxCallbacks());
  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SVC);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}

void loop() {
  if (pendingSend.length()) { String s = pendingSend; pendingSend = ""; addCodes(s); }
  if (wantStatus) {
    wantStatus = false;
    if (signalBars < 0) signalBars = readSignal();
    notifyLine("STATUS queued=" + String(countCodes()) + " signal=" + String(max(0, signalBars)) + " sent=" + String(sentTotal) + " imei=" + imei + " last=" + lastResult);
  }
  uint32_t now = millis();
  // Send once the phone has stopped adding codes for a moment (an SOS goes at once), and not while backing off.
  bool urgent = queue.indexOf("VG1.") >= 0 && now - lastQueued > 2000;
  if (queue.length() && now >= backoffUntil && (urgent || now - lastQueued > BATCH_WAIT_MS)) sendBatch();
  if (wantCheck || (now - lastMailbox > MAILBOX_EVERY_MS && now >= backoffUntil)) {
    wantCheck = false;
    signalBars = readSignal();
    int mo;
    if (signalBars >= 1) session(nullptr, &mo);
    else lastMailbox = now;  // try again at the next interval
  }
  delay(100);
}
