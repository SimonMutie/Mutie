// Direct link from the phone to a Meshtastic LoRa radio over Bluetooth (Web Bluetooth: Chrome on Android, desktop Chrome/Edge).
// Sends and receives plain text on a mesh channel; Vigilens codes travel inside that text, already encrypted.
// Uses the Meshtastic BLE API: write ToRadio protobufs, read FromRadio protobufs when fromNum notifies.
// Experimental: test with your own radios before relying on it.

const SERVICE = '6ba1b218-15a8-461f-9fa8-5dcae273eafd';
const TO_RADIO = 'f75c76d2-129e-4dad-a1dd-7866124401e7';
const FROM_RADIO = '2c55e69e-4993-11ed-b878-0242ac120002';
const FROM_NUM = 'ed9da18c-a800-4f66-a670-aa7547e34453';
const TEXT_MESSAGE_APP = 1;
const BROADCAST = 0xffffffff;

// ── tiny protobuf writer/reader (only what we need) ──
function varint(n: number): number[] {
  const out: number[] = [];
  n = n >>> 0;
  while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n >>>= 7; }
  out.push(n);
  return out;
}
const tag = (field: number, wire: number) => varint((field << 3) | wire);
const lenField = (field: number, bytes: Uint8Array | number[]) => [...tag(field, 2), ...varint(bytes.length), ...bytes];
const fixed32 = (field: number, n: number) => [...tag(field, 5), n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const vField = (field: number, n: number) => [...tag(field, 0), ...varint(n)];

type Fields = Map<number, (number | Uint8Array)[]>;
function parse(buf: Uint8Array): Fields {
  const f: Fields = new Map();
  let i = 0;
  const rv = () => { let r = 0, s = 0, b; do { b = buf[i++]; r += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80 && i < buf.length); return r; };
  while (i < buf.length) {
    const key = rv(), field = Math.floor(key / 8), wire = key & 7;
    let val: number | Uint8Array;
    if (wire === 0) val = rv();
    else if (wire === 1) { val = 0; i += 8; }
    else if (wire === 2) { const l = rv(); val = buf.subarray(i, i + l); i += l; }
    else if (wire === 5) { val = buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24); i += 4; }
    else break;
    f.set(field, [...(f.get(field) || []), val]);
  }
  return f;
}

/** ToRadio{want_config_id}: asks a radio to start streaming (and send its queued messages). */
export function wantConfig(): Uint8Array {
  return new Uint8Array(vField(3, Math.floor(Math.random() * 1e9)));
}

export function encodeTextToRadio(text: string, channel = 0): Uint8Array {
  const data = [...vField(1, TEXT_MESSAGE_APP), ...lenField(2, new TextEncoder().encode(text))];
  const id = crypto.getRandomValues(new Uint32Array(1))[0];
  const packet = [...fixed32(2, BROADCAST), ...vField(3, channel), ...lenField(4, data), ...fixed32(6, id), ...vField(9, 3)];
  return new Uint8Array(lenField(1, packet));
}

/** Returns the text of a received TEXT_MESSAGE_APP packet, or null for anything else. */
export function decodeFromRadioText(buf: Uint8Array): { text: string; from: number } | null {
  const fr = parse(buf);
  const pkt = fr.get(2)?.[0];
  if (!(pkt instanceof Uint8Array)) return null;
  const mp = parse(pkt);
  const dec = mp.get(4)?.[0];
  if (!(dec instanceof Uint8Array)) return null;
  const d = parse(dec);
  if (d.get(1)?.[0] !== TEXT_MESSAGE_APP) return null;
  const payload = d.get(2)?.[0];
  if (!(payload instanceof Uint8Array)) return null;
  return { text: new TextDecoder().decode(payload), from: (mp.get(1)?.[0] as number) >>> 0 };
}

export const meshSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator;

export class MeshRadio {
  name = '';
  private to?: BluetoothRemoteGATTCharacteristic;
  private from?: BluetoothRemoteGATTCharacteristic;
  private device?: BluetoothDevice;
  private draining = false;
  constructor(private onText: (text: string) => void, private onState: (connected: boolean, name: string) => void) {}

  async connect() {
    const bt = (navigator as Navigator & { bluetooth: Bluetooth }).bluetooth;
    this.device = await bt.requestDevice({ filters: [{ services: [SERVICE] }] });
    this.device.addEventListener('gattserverdisconnected', () => this.onState(false, this.name));
    const server = await this.device.gatt!.connect();
    const svc = await server.getPrimaryService(SERVICE);
    this.to = await svc.getCharacteristic(TO_RADIO);
    this.from = await svc.getCharacteristic(FROM_RADIO);
    const num = await svc.getCharacteristic(FROM_NUM);
    this.name = this.device.name || 'Mesh radio';
    // Ask for config so the radio starts streaming, then read everything queued.
    await this.to.writeValue(new Uint8Array(vField(3, Math.floor(Math.random() * 1e9))) as unknown as BufferSource);
    await num.startNotifications();
    num.addEventListener('characteristicvaluechanged', () => this.drain());
    await this.drain();
    this.onState(true, this.name);
  }

  private async drain() {
    if (this.draining || !this.from) return;
    this.draining = true;
    try {
      for (let i = 0; i < 500; i++) {
        const v = await this.from.readValue();
        if (!v.byteLength) break;
        const msg = decodeFromRadioText(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
        if (msg) this.onText(msg.text);
      }
    } finally { this.draining = false; }
  }

  get connected() { return !!this.device?.gatt?.connected; }

  async send(text: string, channel = 0) {
    if (!this.to || !this.connected) throw new Error('Radio not connected');
    await this.to.writeValue(encodeTextToRadio(text, channel) as unknown as BufferSource);
  }

  disconnect() { this.device?.gatt?.disconnect(); }
}
