#!/usr/bin/env python3
"""
Vigilens mesh gateway — runs on a Raspberry Pi (or any Linux box) at a base such as Garissa or Lodwar.

Hardware
  * A Meshtastic LoRa node on USB serial (e.g. RAK WisBlock, Heltec, T-Beam) on the team's private channel.
  * Optional: a RockBLOCK 9603 (Iridium SBD) on a second serial port, for when the base has no internet.

What it does
  1. Listens on the mesh for text messages that contain Vigilens codes ("VG1." + 28 chars).
  2. Sends them to HQ: over the internet when it has any (Wi-Fi, VSAT, Starlink), otherwise over Iridium SBD,
     packing up to 10 codes into one 340-byte satellite message. Codes are queued on disk until sent.
  3. Rebroadcasts HQ alerts, roll calls and team-board notes onto the mesh, fetched over the internet or received
     as Iridium MT messages. Board notes stay encrypted; only Vigilens apps of that organisation can read them.

The gateway never needs the field devices' keys: codes are already encrypted and authenticated end to end.

    pip install meshtastic pyserial requests
    VIGILENS_API=https://vigilens.example.workers.dev VIGILENS_GATEWAY_TOKEN=... \\
      python3 vigilens_gateway.py --mesh /dev/ttyUSB0 --sbd /dev/ttyUSB1 --name garissa
"""
import argparse
import json
import logging
import os
import re
import threading
import time
from pathlib import Path

import requests

PACKET_RE = re.compile(r"VG1\.[A-Za-z0-9_-]{28}|VG[BI]\.[A-Za-z0-9_-]{20,260}")  # status codes, board notes, incident reports
SBD_MAX = 340
log = logging.getLogger("vigilens-gw")


class Queue:
    """Durable FIFO of codes waiting to reach HQ (survives power cuts)."""

    def __init__(self, path: Path):
        self.path, self.lock = path, threading.Lock()
        self.items = json.loads(path.read_text()) if path.exists() else []

    def add(self, codes):
        with self.lock:
            new = [c for c in codes if c not in self.items]
            self.items.extend(new)
            self._save()
            return len(new)

    def peek(self, n):
        with self.lock:
            return list(self.items[:n])

    def remove(self, codes):
        with self.lock:
            self.items = [c for c in self.items if c not in codes]
            self._save()

    def _save(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.items))
        tmp.replace(self.path)


class RockBlock:
    """Minimal Iridium SBD driver using the 9603 AT command set."""

    def __init__(self, port: str):
        import serial  # pyserial

        self.ser = serial.Serial(port, 19200, timeout=2)
        self.lock = threading.Lock()

    def _cmd(self, cmd: str, wait: float = 2.0) -> str:
        self.ser.reset_input_buffer()
        self.ser.write((cmd + "\r").encode())
        end, out = time.time() + wait, b""
        while time.time() < end:
            out += self.ser.read(self.ser.in_waiting or 1)
            if b"OK\r" in out or b"ERROR" in out:
                break
        return out.decode(errors="replace")

    def session(self, text: str | None):
        """Send text (or just check for mail). Returns (sent_ok, incoming_text_or_None)."""
        with self.lock:
            if text:
                r = self._cmd("AT+SBDWT=" + text)
                if "OK" not in r:
                    log.warning("SBDWT failed: %r", r)
                    return False, None
            else:
                self._cmd("AT+SBDD0")  # clear MO buffer for a mailbox check
            r = self._cmd("AT+SBDIX", wait=60)
            m = re.search(r"\+SBDIX:\s*(\d+),\s*\d+,\s*(\d+),\s*\d+,\s*(\d+),\s*(\d+)", r)
            if not m:
                log.warning("No SBDIX response: %r", r)
                return False, None
            mo_status, mt_status, mt_len, queued = (int(x) for x in m.groups())
            incoming = None
            if mt_status == 1 and mt_len:
                rt = self._cmd("AT+SBDRT", wait=5)
                incoming = rt.split("+SBDRT:", 1)[-1].replace("OK", "").strip()
            if queued:
                log.info("%d more MT messages waiting at the gateway", queued)
            return mo_status <= 2, incoming


class Gateway:
    def __init__(self, args):
        self.api = os.environ.get("VIGILENS_API", "").rstrip("/")
        self.token = os.environ.get("VIGILENS_GATEWAY_TOKEN", "")
        self.name = args.name
        state = Path(args.state)
        state.mkdir(parents=True, exist_ok=True)
        self.queue = Queue(state / "queue.json")
        self.last_alert_file = state / "last_alert"
        self.last_alert = int(self.last_alert_file.read_text()) if self.last_alert_file.exists() else 0
        self.last_board_file = state / "last_board"
        self.last_board = int(self.last_board_file.read_text()) if self.last_board_file.exists() else 0
        self.heard_on_mesh: set[str] = set()  # codes that came from this mesh: never echo them back onto it
        self.sbd = RockBlock(args.sbd) if args.sbd else None
        self.mesh = None
        self.mesh_port = args.mesh
        self.channel = args.channel
        self.seen_broadcasts: set[str] = set()

    # ---- mesh ----
    def start_mesh(self):
        import meshtastic.serial_interface
        from pubsub import pub

        pub.subscribe(self.on_mesh_text, "meshtastic.receive.text")
        self.mesh = meshtastic.serial_interface.SerialInterface(self.mesh_port)
        log.info("Mesh node connected on %s", self.mesh_port or "auto-detected port")

    def on_mesh_text(self, packet, interface):  # noqa: ARG002 (pubsub signature)
        text = (packet.get("decoded") or {}).get("text", "")
        codes = PACKET_RE.findall(text)
        self.heard_on_mesh.update(codes)
        if codes:
            n = self.queue.add(codes)
            log.info("Mesh: %d new code(s) from node %s", n, packet.get("fromId"))

    def broadcast(self, text: str):
        if not self.mesh or text in self.seen_broadcasts:
            return
        self.seen_broadcasts.add(text)
        # Meshtastic text payloads are ~200 bytes; split long alerts.
        for i in range(0, len(text), 190):
            self.mesh.sendText(text[i:i + 190], channelIndex=self.channel)
            time.sleep(2)
        log.info("Broadcast on mesh: %s", text[:80])

    # ---- uplink ----
    def internet_up(self) -> bool:
        if not self.api:
            return False
        try:
            return requests.get(self.api + "/api/health", timeout=6).ok
        except requests.RequestException:
            return False

    def send_internet(self) -> bool:
        batch = self.queue.peek(100)
        if not batch:
            return True
        try:
            r = requests.post(self.api + "/api/ingest/gateway", json={"gateway": self.name, "packets": batch},
                              headers={"Authorization": "Bearer " + self.token}, timeout=15)
            r.raise_for_status()
            # Delivered (or definitively rejected, e.g. revoked device): drop from the queue either way.
            self.queue.remove(batch)
            log.info("Internet: delivered %d code(s)", len(batch))
            return True
        except requests.RequestException as e:
            log.warning("Internet send failed: %s", e)
            return False

    def poll_alerts_internet(self):
        try:
            r = requests.get(f"{self.api}/api/ingest/gateway/outbox?after={self.last_alert}&board={self.last_board}",
                             headers={"Authorization": "Bearer " + self.token}, timeout=15)
            r.raise_for_status()
            data = r.json()
            for b in data.get("board", []):
                if b["packet"] not in self.heard_on_mesh:
                    self.broadcast(b["packet"])
                self.last_board = max(self.last_board, b["id"])
            self.last_board_file.write_text(str(self.last_board))
            for a in data.get("alerts", []):
                # Each organisation's alert goes on the air as its own encrypted code: the mesh is shared, and
                # only that organisation's Vigilens apps can read (and ring for) it.
                if a.get("packet"):
                    self.broadcast(a["packet"])
                self.last_alert = max(self.last_alert, a["id"])
            self.last_alert_file.write_text(str(self.last_alert))
        except requests.RequestException as e:
            log.warning("Alert poll failed: %s", e)

    def send_satellite(self):
        batch, size = [], 0
        for c in self.queue.peek(20):
            if size + len(c) + 1 > SBD_MAX:
                break
            batch.append(c)
            size += len(c) + 1
        ok, incoming = self.sbd.session(" ".join(batch) if batch else None)
        if ok and batch:
            self.queue.remove(batch)
            log.info("Satellite: delivered %d code(s)", len(batch))
        if incoming:
            # A board note arrives as its encrypted code; an alert as plain text. Either is rebroadcast as-is.
            notes = [c for c in PACKET_RE.findall(incoming) if c.startswith("VGB.") and c not in self.heard_on_mesh]
            for n in notes:
                self.broadcast(n)
            if not notes:
                self.broadcast(incoming)

    def run(self, interval: int):
        self.start_mesh()
        last_mailbox = 0.0
        while True:
            try:
                if self.internet_up():
                    self.send_internet()
                    self.poll_alerts_internet()
                elif self.sbd and (self.queue.peek(1) or time.time() - last_mailbox > 600):
                    # Send queued codes at once; otherwise check the satellite mailbox every 10 minutes.
                    self.send_satellite()
                    last_mailbox = time.time()
            except Exception:  # keep the gateway alive whatever happens
                log.exception("Loop error")
            time.sleep(interval)


def main():
    ap = argparse.ArgumentParser(description="Vigilens mesh gateway")
    ap.add_argument("--mesh", default=None, help="Meshtastic serial port (auto-detect if omitted)")
    ap.add_argument("--sbd", default=None, help="RockBLOCK serial port, e.g. /dev/ttyUSB1")
    ap.add_argument("--name", default="gateway", help="Name of this base, e.g. garissa")
    ap.add_argument("--channel", type=int, default=0, help="Meshtastic channel index for alerts")
    ap.add_argument("--state", default="/var/lib/vigilens-gw", help="Directory for the durable queue")
    ap.add_argument("--interval", type=int, default=15, help="Seconds between cycles")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    Gateway(args).run(args.interval)


if __name__ == "__main__":
    main()
