import { Native, ensureLinkPermission, isNative } from './native';

/**
 * The Vigilens Sat Link: a pocket box (vigilens/satlink: an ESP32 and a RockBLOCK 9603 Iridium modem) the phone
 * reaches over Bluetooth. The phone hands it Vigilens codes — already encrypted — and the box sends them by
 * satellite from anywhere with a view of the sky, keeping them until it can. Messages from HQ come back the same way.
 *
 * Two ways in: the Android app's own Bluetooth (VigilensMeshPlugin), or Web Bluetooth in Chrome. Both speak the
 * box's text-line protocol (see the firmware): SEND <codes> / STATUS / CHECK out; QUEUED, SENT, STATUS, MT, ERR in.
 */

const SVC = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
const TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export interface SatStatus { queued: number; signal: number; sent: number; imei: string; last: string }

export interface SatEvents {
  /** A message from HQ (alert, roll call, team note) that came down by satellite. */
  onMessage: (text: string) => void;
  onState: (connected: boolean, name: string) => void;
  onStatus: (s: SatStatus) => void;
  onSent: (n: number) => void;
  onError: (reason: string) => void;
}

export const satWebSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator;

/** Reads one line from the box and calls the right handler. */
export function handleSatLine(line: string, ev: SatEvents) {
  if (line.startsWith('MT ')) ev.onMessage(line.slice(3));
  else if (line.startsWith('SENT ')) ev.onSent(Number(line.slice(5)) || 0);
  else if (line.startsWith('ERR ')) ev.onError(line.slice(4));
  else if (line.startsWith('STATUS ') || line.startsWith('QUEUED ')) {
    const kv = Object.fromEntries(line.split(' ').slice(1).map((p) => p.split('=')));
    if (line.startsWith('QUEUED ')) kv.queued = line.slice(7);
    ev.onStatus({ queued: Number(kv.queued) || 0, signal: Number(kv.signal) || 0, sent: Number(kv.sent) || 0, imei: kv.imei || '', last: (kv.last || '').replace(/_/g, ' ') });
  }
}

export interface SatLink {
  name: string;
  readonly connected: boolean;
  /** Hand codes to the box; it sends them by satellite and keeps them until it can. */
  send(codes: string[]): Promise<void>;
  status(): Promise<void>;
  checkMailbox(): Promise<void>;
  disconnect(): void;
}

/** Chrome on Android or a computer: Web Bluetooth. */
export class WebSatLink implements SatLink {
  name = '';
  private rx?: BluetoothRemoteGATTCharacteristic;
  private device?: BluetoothDevice;
  private buf = '';
  private live = false;
  constructor(private ev: SatEvents) {}

  async connect() {
    const nav = navigator as Navigator & { bluetooth: Bluetooth };
    this.device = await nav.bluetooth.requestDevice({ filters: [{ services: [SVC] }] });
    this.name = this.device.name || 'Vigilens Sat';
    this.device.addEventListener('gattserverdisconnected', () => { this.live = false; this.ev.onState(false, this.name); });
    const server = await this.device.gatt!.connect();
    const svc = await server.getPrimaryService(SVC);
    this.rx = await svc.getCharacteristic(RX);
    const tx = await svc.getCharacteristic(TX);
    tx.addEventListener('characteristicvaluechanged', (e) => {
      this.buf += new TextDecoder().decode((e.target as BluetoothRemoteGATTCharacteristic).value!);
      let nl;
      while ((nl = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (line) handleSatLine(line, this.ev);
      }
    });
    await tx.startNotifications();
    this.live = true;
    this.ev.onState(true, this.name);
    await this.status();
  }

  get connected() { return this.live; }

  private async write(line: string) {
    if (!this.rx || !this.live) throw new Error('Satellite link not connected');
    const bytes = new TextEncoder().encode(line + '\n');
    for (let i = 0; i < bytes.length; i += 160) await this.rx.writeValueWithResponse(bytes.slice(i, i + 160));
  }

  send(codes: string[]) { return this.write(`SEND ${codes.join(' ')}`); }
  status() { return this.write('STATUS'); }
  checkMailbox() { return this.write('CHECK'); }
  disconnect() { this.device?.gatt?.disconnect(); this.live = false; }
}

/** The Android app: the phone's own Bluetooth through the Vigilens plugin. */
export class NativeSatLink implements SatLink {
  name = '';
  private live = false;
  private subs: { remove: () => Promise<void> }[] = [];
  constructor(private ev: SatEvents) {}

  static async scan() {
    if (!(await ensureLinkPermission())) throw new Error('Bluetooth permission was not given');
    return (await Native.scanSat()).devices;
  }

  async connect(id: string) {
    this.subs.push(await Native.addListener('satLine', (e) => handleSatLine(e.line, this.ev)));
    this.subs.push(await Native.addListener('satState', (e) => { this.live = e.connected; this.ev.onState(e.connected, e.name); }));
    const r = await Native.connectSat({ id });
    this.name = r.name;
    this.live = true;
    this.ev.onState(true, this.name);
    await this.status();
  }

  get connected() { return this.live; }
  send(codes: string[]) { return Native.writeSat({ line: `SEND ${codes.join(' ')}` }); }
  status() { return Native.writeSat({ line: 'STATUS' }); }
  checkMailbox() { return Native.writeSat({ line: 'CHECK' }); }
  disconnect() { void Native.disconnectSat(); this.subs.forEach((s) => void s.remove()); this.subs = []; this.live = false; }
}

export const satLinkAvailable = () => isNative || satWebSupported();
