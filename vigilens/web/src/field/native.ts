import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { decodeFromRadioText, encodeTextToRadio, wantConfig } from './mesh';

/** True inside the Android app (Capacitor); false in a browser. */
export const isNative = Capacitor.isNativePlatform();

interface Links {
  checkLinks(): Promise<{ granted: boolean; peersRunning: boolean; peers: number; lora: boolean; loraName: string }>;
  requestLinks(): Promise<{ granted: boolean }>;
  startPeers(o: { name: string }): Promise<void>;
  stopPeers(): Promise<void>;
  sendPeers(o: { data: string; id?: string }): Promise<{ sentTo: number }>;
  scanLora(): Promise<{ devices: { id: string; name: string }[] }>;
  connectLora(o: { id: string }): Promise<{ name: string }>;
  disconnectLora(): Promise<void>;
  writeLora(o: { data: string }): Promise<void>;
  drainLora(): Promise<void>;
  scanSat(): Promise<{ devices: { id: string; name: string }[] }>;
  connectSat(o: { id: string }): Promise<{ name: string }>;
  disconnectSat(): Promise<void>;
  writeSat(o: { line: string }): Promise<void>;
  addListener(event: 'peerConnected' | 'peerLost', fn: (e: { id: string; count: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'peerData', fn: (e: { id: string; data: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'loraData', fn: (e: { data: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'loraState', fn: (e: { connected: boolean; name: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'satLine', fn: (e: { line: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'satState', fn: (e: { connected: boolean; name: string }) => void): Promise<PluginListenerHandle>;
}
export const Native = registerPlugin<Links>('VigilensMesh');

export const toB64 = (u: Uint8Array) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Bluetooth and nearby-devices permission, asked once and then checked until answered (up to 30 s). */
export async function ensureLinkPermission(): Promise<boolean> {
  if ((await Native.checkLinks()).granted) return true;
  await Native.requestLinks();
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if ((await Native.checkLinks()).granted) return true;
  }
  return false;
}

/** A LoRa radio reached through the Android app's own Bluetooth (the app's WebView has no Web Bluetooth). */
export class NativeLoRa {
  name = '';
  private live = false;
  private subs: PluginListenerHandle[] = [];
  constructor(private onText: (text: string) => void, private onState: (connected: boolean, name: string) => void) {}

  static async scan() {
    if (!(await ensureLinkPermission())) throw new Error('Bluetooth permission was not given');
    return (await Native.scanLora()).devices;
  }

  async connect(id: string) {
    this.subs.push(await Native.addListener('loraData', (e) => { const m = decodeFromRadioText(fromB64(e.data)); if (m) this.onText(m.text); }));
    this.subs.push(await Native.addListener('loraState', (e) => { this.live = e.connected; this.onState(e.connected, e.name); }));
    const r = await Native.connectLora({ id });
    this.name = r.name;
    this.live = true;
    await Native.writeLora({ data: toB64(wantConfig()) });
    await Native.drainLora();
    this.onState(true, this.name);
  }

  get connected() { return this.live; }

  async send(text: string, channel = 0) {
    if (!this.live) throw new Error('Radio not connected');
    await Native.writeLora({ data: toB64(encodeTextToRadio(text, channel)) });
  }

  disconnect() {
    void Native.disconnectLora();
    this.subs.forEach((s) => void s.remove());
    this.subs = [];
    this.live = false;
  }
}
