package com.afrilens.vigilens;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Vigilens's two direct links, for when there is no internet and no phone network:
 *
 *  1. Phone to phone (Google Nearby Connections, P2P_CLUSTER over Bluetooth and Wi-Fi): every phone running Vigilens
 *     advertises and discovers at once, connects to any other in range and passes opaque byte bundles. The app
 *     decides what to send (encrypted Vigilens codes); this layer only moves bytes. Phones advertise a random name,
 *     never the person's.
 *
 *  2. LoRa radio (Meshtastic over Bluetooth LE): a GATT pipe. The app builds the Meshtastic protobufs (mesh.ts) and
 *     this layer writes them to ToRadio and streams FromRadio back whenever the radio signals new data.
 *
 * Events to the app: peerConnected / peerLost {id, count}, peerData {id, data(base64)}, loraData {data(base64)},
 * loraState {connected, name}, satLine {line}, satState {connected, name}.
 *
 * Satellite link (Dec 2026): a Vigilens Sat Link box (vigilens/satlink: ESP32 + RockBLOCK 9603) over Bluetooth,
 * using the Nordic UART service layout; the app writes text lines and gets text lines back (scanSat, connectSat,
 * writeSat, disconnectSat).
 */
@CapacitorPlugin(name = "VigilensMesh")
public class VigilensMeshPlugin extends Plugin {

    private static final String SERVICE_ID = "com.afrilens.vigilens.mesh";
    private static final int PERMISSION_REQUEST = 4711;

    // ───────────── permissions ─────────────

    private String[] neededPermissions() {
        List<String> p = new ArrayList<>();
        p.add(Manifest.permission.ACCESS_FINE_LOCATION);
        p.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            p.add(Manifest.permission.BLUETOOTH_SCAN);
            p.add(Manifest.permission.BLUETOOTH_CONNECT);
            p.add(Manifest.permission.BLUETOOTH_ADVERTISE);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            p.add(Manifest.permission.NEARBY_WIFI_DEVICES);
            p.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        return p.toArray(new String[0]);
    }

    private boolean allGranted() {
        for (String s : neededPermissions()) {
            if (s.equals(Manifest.permission.POST_NOTIFICATIONS)) continue; // nice to have, not required for the mesh
            if (ContextCompat.checkSelfPermission(getContext(), s) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    @PluginMethod
    public void checkLinks(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", allGranted());
        r.put("peersRunning", client != null);
        r.put("peers", connected.size());
        r.put("lora", gatt != null && loraReady);
        r.put("loraName", loraName);
        call.resolve(r);
    }

    /** Asks for Bluetooth, nearby-devices and location permission. The app polls checkLinks for the answer. */
    @PluginMethod
    public void requestLinks(PluginCall call) {
        if (!allGranted() && getActivity() != null) {
            ActivityCompat.requestPermissions(getActivity(), neededPermissions(), PERMISSION_REQUEST);
        }
        JSObject r = new JSObject();
        r.put("granted", allGranted());
        call.resolve(r);
    }

    // ───────────── phone to phone ─────────────

    private ConnectionsClient client;
    private String myName = "";
    private final Set<String> connected = new HashSet<>();
    private final Set<String> pending = new HashSet<>();

    private final PayloadCallback payloadCallback = new PayloadCallback() {
        @Override
        public void onPayloadReceived(@NonNull String endpointId, @NonNull Payload payload) {
            if (payload.getType() != Payload.Type.BYTES) return;
            byte[] bytes = payload.asBytes();
            if (bytes == null) return;
            JSObject e = new JSObject();
            e.put("id", endpointId);
            e.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            notifyListeners("peerData", e);
        }

        @Override
        public void onPayloadTransferUpdate(@NonNull String endpointId, @NonNull PayloadTransferUpdate update) { }
    };

    private final ConnectionLifecycleCallback lifecycle = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(@NonNull String endpointId, @NonNull ConnectionInfo info) {
            // Every Vigilens phone accepts every other: what travels is already encrypted and authenticated.
            if (client != null) client.acceptConnection(endpointId, payloadCallback);
        }

        @Override
        public void onConnectionResult(@NonNull String endpointId, @NonNull ConnectionResolution result) {
            pending.remove(endpointId);
            if (result.getStatus().isSuccess()) {
                connected.add(endpointId);
                JSObject e = new JSObject();
                e.put("id", endpointId);
                e.put("count", connected.size());
                notifyListeners("peerConnected", e);
            }
        }

        @Override
        public void onDisconnected(@NonNull String endpointId) {
            connected.remove(endpointId);
            JSObject e = new JSObject();
            e.put("id", endpointId);
            e.put("count", connected.size());
            notifyListeners("peerLost", e);
        }
    };

    private final EndpointDiscoveryCallback discovery = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(@NonNull String endpointId, @NonNull DiscoveredEndpointInfo info) {
            if (client == null || connected.contains(endpointId) || pending.contains(endpointId)) return;
            // Only one side asks, so two phones don't both request at once: the one with the smaller name.
            if (myName.compareTo(info.getEndpointName()) > 0) return;
            pending.add(endpointId);
            client.requestConnection(myName, endpointId, lifecycle).addOnFailureListener(err -> pending.remove(endpointId));
        }

        @Override
        public void onEndpointLost(@NonNull String endpointId) {
            pending.remove(endpointId);
        }
    };

    @PluginMethod
    public void startPeers(PluginCall call) {
        if (!allGranted()) {
            call.reject("Bluetooth and nearby-devices permission is needed");
            return;
        }
        if (client != null) {
            call.resolve();
            return;
        }
        myName = call.getString("name", "vg-" + UUID.randomUUID().toString().substring(0, 8));
        client = Nearby.getConnectionsClient(getContext());
        AdvertisingOptions ao = new AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build();
        DiscoveryOptions dopt = new DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build();
        client.startAdvertising(myName, SERVICE_ID, lifecycle, ao);
        client.startDiscovery(SERVICE_ID, discovery, dopt);
        call.resolve();
    }

    @PluginMethod
    public void stopPeers(PluginCall call) {
        if (client != null) {
            client.stopAdvertising();
            client.stopDiscovery();
            client.stopAllEndpoints();
        }
        client = null;
        connected.clear();
        pending.clear();
        call.resolve();
    }

    /** Sends bytes to one connected phone (id) or to all of them. Payloads are at most 32 KB: the app chunks. */
    @PluginMethod
    public void sendPeers(PluginCall call) {
        String data = call.getString("data");
        String id = call.getString("id");
        if (client == null || data == null) {
            call.reject("Phone mesh not running");
            return;
        }
        byte[] bytes = Base64.decode(data, Base64.NO_WRAP);
        List<String> to = new ArrayList<>();
        if (id != null) {
            if (connected.contains(id)) to.add(id);
        } else {
            to.addAll(connected);
        }
        if (!to.isEmpty()) client.sendPayload(to, Payload.fromBytes(bytes));
        JSObject r = new JSObject();
        r.put("sentTo", to.size());
        call.resolve(r);
    }

    // ───────────── LoRa radio (Meshtastic over BLE) ─────────────

    private static final UUID MESH_SERVICE = UUID.fromString("6ba1b218-15a8-461f-9fa8-5dcae273eafd");
    private static final UUID TO_RADIO = UUID.fromString("f75c76d2-129e-4dad-a1dd-7866124401e7");
    private static final UUID FROM_RADIO = UUID.fromString("2c55e69e-4993-11ed-b878-0242ac120002");
    private static final UUID FROM_NUM = UUID.fromString("ed9da18c-a800-4f66-a670-aa7547e34453");
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private final Handler main = new Handler(Looper.getMainLooper());
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic toRadio, fromRadio, fromNum;
    private boolean loraReady = false;
    private String loraName = "";
    private PluginCall connectCall;

    /** One GATT operation at a time: Android drops any started before the previous one completes. */
    private final ArrayDeque<Runnable> ops = new ArrayDeque<>();
    private boolean opBusy = false;

    private void enqueue(Runnable r) {
        main.post(() -> {
            ops.add(r);
            if (!opBusy) next();
        });
    }

    private void next() {
        Runnable r = ops.poll();
        if (r == null) {
            opBusy = false;
            return;
        }
        opBusy = true;
        r.run();
    }

    private void opDone() {
        main.post(this::next);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void scanLora(PluginCall call) {
        if (!allGranted()) {
            call.reject("Bluetooth permission is needed");
            return;
        }
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Turn Bluetooth on first");
            return;
        }
        BluetoothLeScanner scanner = adapter.getBluetoothLeScanner();
        Map<String, String> found = new HashMap<>();
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                BluetoothDevice d = result.getDevice();
                String name = d.getName();
                found.put(d.getAddress(), name == null ? "Meshtastic radio" : name);
            }
        };
        List<ScanFilter> filters = new ArrayList<>();
        filters.add(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(MESH_SERVICE)).build());
        ScanSettings settings = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        scanner.startScan(filters, settings, cb);
        main.postDelayed(() -> {
            try { scanner.stopScan(cb); } catch (Exception ignored) { }
            JSArray list = new JSArray();
            for (Map.Entry<String, String> e : found.entrySet()) {
                JSObject o = new JSObject();
                o.put("id", e.getKey());
                o.put("name", e.getValue());
                list.put(o);
            }
            JSObject r = new JSObject();
            r.put("devices", list);
            call.resolve(r);
        }, 6000);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void connectLora(PluginCall call) {
        String id = call.getString("id");
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
        if (adapter == null || id == null) {
            call.reject("No radio chosen");
            return;
        }
        disconnectGatt();
        BluetoothDevice dev = adapter.getRemoteDevice(id);
        loraName = dev.getName() == null ? "Meshtastic radio" : dev.getName();
        connectCall = call;
        call.setKeepAlive(true);
        gatt = dev.connectGatt(getContext(), false, gattCallback, BluetoothDevice.TRANSPORT_LE);
    }

    @PluginMethod
    public void disconnectLora(PluginCall call) {
        disconnectGatt();
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    private void disconnectGatt() {
        loraReady = false;
        ops.clear();
        opBusy = false;
        if (gatt != null) {
            try { gatt.disconnect(); gatt.close(); } catch (Exception ignored) { }
        }
        gatt = null;
    }

    /** Writes one ToRadio protobuf (base64) to the radio. */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void writeLora(PluginCall call) {
        String data = call.getString("data");
        if (gatt == null || toRadio == null || !loraReady || data == null) {
            call.reject("Radio not connected");
            return;
        }
        byte[] bytes = Base64.decode(data, Base64.NO_WRAP);
        enqueue(() -> {
            boolean ok;
            if (Build.VERSION.SDK_INT >= 33) {
                ok = gatt.writeCharacteristic(toRadio, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothGatt.GATT_SUCCESS;
            } else {
                toRadio.setValue(bytes);
                toRadio.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                ok = gatt.writeCharacteristic(toRadio);
            }
            if (!ok) opDone();
        });
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    private void readFromRadio() {
        enqueue(() -> {
            if (gatt == null || fromRadio == null || !gatt.readCharacteristic(fromRadio)) opDone();
        });
    }

    private void emitLoraState() {
        JSObject e = new JSObject();
        e.put("connected", loraReady);
        e.put("name", loraName);
        notifyListeners("loraState", e);
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                main.post(() -> g.requestMtu(512));
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                loraReady = false;
                main.post(() -> {
                    if (connectCall != null) {
                        connectCall.reject("The radio disconnected");
                        connectCall.release(getBridge());
                        connectCall = null;
                    }
                    emitLoraState();
                });
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onMtuChanged(BluetoothGatt g, int mtu, int status) {
            main.post(g::discoverServices);
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            BluetoothGattService s = g.getService(MESH_SERVICE);
            if (s == null) {
                main.post(() -> {
                    if (connectCall != null) {
                        connectCall.reject("That device is not a Meshtastic radio");
                        connectCall.release(getBridge());
                        connectCall = null;
                    }
                });
                return;
            }
            toRadio = s.getCharacteristic(TO_RADIO);
            fromRadio = s.getCharacteristic(FROM_RADIO);
            fromNum = s.getCharacteristic(FROM_NUM);
            enqueue(() -> {
                g.setCharacteristicNotification(fromNum, true);
                BluetoothGattDescriptor d = fromNum.getDescriptor(CCCD);
                boolean ok;
                if (d == null) ok = false;
                else if (Build.VERSION.SDK_INT >= 33) ok = g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == BluetoothGatt.GATT_SUCCESS;
                else {
                    d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    ok = g.writeDescriptor(d);
                }
                if (!ok) opDone();
            });
            enqueue(() -> {
                loraReady = true;
                main.post(() -> {
                    if (connectCall != null) {
                        JSObject r = new JSObject();
                        r.put("name", loraName);
                        connectCall.resolve(r);
                        connectCall.release(getBridge());
                        connectCall = null;
                    }
                    emitLoraState();
                });
                opDone();
            });
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            opDone();
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            opDone();
        }

        // Android 13+
        @Override
        public void onCharacteristicRead(@NonNull BluetoothGatt g, @NonNull BluetoothGattCharacteristic c, @NonNull byte[] value, int status) {
            handleRead(value);
        }

        // Android 12 and older
        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            if (Build.VERSION.SDK_INT < 33) handleRead(c.getValue());
        }

        @Override
        public void onCharacteristicChanged(@NonNull BluetoothGatt g, @NonNull BluetoothGattCharacteristic c, @NonNull byte[] value) {
            if (FROM_NUM.equals(c.getUuid())) readFromRadio();
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            if (Build.VERSION.SDK_INT < 33 && FROM_NUM.equals(c.getUuid())) readFromRadio();
        }
    };

    /** A FromRadio packet arrived: pass it up and read again until the radio's queue is empty. */
    private void handleRead(byte[] value) {
        if (value != null && value.length > 0) {
            JSObject e = new JSObject();
            e.put("data", Base64.encodeToString(value, Base64.NO_WRAP));
            main.post(() -> notifyListeners("loraData", e));
            opDone();
            readFromRadio();
        } else {
            opDone();
        }
    }

    /** The app asks for an explicit drain after it sends want_config, so the radio's backlog comes through. */
    @PluginMethod
    public void drainLora(PluginCall call) {
        readFromRadio();
        call.resolve();
    }

    // ───────────── Satellite link (Vigilens Sat Link box over BLE, Nordic UART layout) ─────────────

    private static final UUID SAT_SERVICE = UUID.fromString("6e400001-b5a3-f393-e0a9-e50e24dcca9e");
    private static final UUID SAT_RX = UUID.fromString("6e400002-b5a3-f393-e0a9-e50e24dcca9e");
    private static final UUID SAT_TX = UUID.fromString("6e400003-b5a3-f393-e0a9-e50e24dcca9e");

    private BluetoothGatt satGatt;
    private BluetoothGattCharacteristic satRx;
    private boolean satReady = false;
    private String satName = "";
    private PluginCall satConnectCall;
    private final StringBuilder satBuf = new StringBuilder();
    /** The satellite link has its own queue of GATT operations, apart from the LoRa radio's. */
    private final ArrayDeque<Runnable> satOps = new ArrayDeque<>();
    private boolean satBusy = false;

    private void satEnqueue(Runnable r) {
        main.post(() -> {
            satOps.add(r);
            if (!satBusy) satNext();
        });
    }

    private void satNext() {
        Runnable r = satOps.poll();
        if (r == null) {
            satBusy = false;
            return;
        }
        satBusy = true;
        r.run();
    }

    private void satDone() {
        main.post(this::satNext);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void scanSat(PluginCall call) {
        if (!allGranted()) {
            call.reject("Bluetooth permission is needed");
            return;
        }
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Turn Bluetooth on first");
            return;
        }
        BluetoothLeScanner scanner = adapter.getBluetoothLeScanner();
        Map<String, String> found = new HashMap<>();
        ScanCallback cb = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                BluetoothDevice d = result.getDevice();
                String name = d.getName();
                found.put(d.getAddress(), name == null ? "Vigilens Sat" : name);
            }
        };
        List<ScanFilter> filters = new ArrayList<>();
        filters.add(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SAT_SERVICE)).build());
        ScanSettings settings = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        scanner.startScan(filters, settings, cb);
        main.postDelayed(() -> {
            try { scanner.stopScan(cb); } catch (Exception ignored) { }
            JSArray list = new JSArray();
            for (Map.Entry<String, String> e : found.entrySet()) {
                JSObject o = new JSObject();
                o.put("id", e.getKey());
                o.put("name", e.getValue());
                list.put(o);
            }
            JSObject r = new JSObject();
            r.put("devices", list);
            call.resolve(r);
        }, 6000);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void connectSat(PluginCall call) {
        String id = call.getString("id");
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = bm == null ? null : bm.getAdapter();
        if (adapter == null || id == null) {
            call.reject("No satellite link chosen");
            return;
        }
        disconnectSatGatt();
        BluetoothDevice dev = adapter.getRemoteDevice(id);
        satName = dev.getName() == null ? "Vigilens Sat" : dev.getName();
        satConnectCall = call;
        call.setKeepAlive(true);
        satGatt = dev.connectGatt(getContext(), false, satCallback, BluetoothDevice.TRANSPORT_LE);
    }

    @PluginMethod
    public void disconnectSat(PluginCall call) {
        disconnectSatGatt();
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    private void disconnectSatGatt() {
        satReady = false;
        satOps.clear();
        satBusy = false;
        satBuf.setLength(0);
        if (satGatt != null) {
            try { satGatt.disconnect(); satGatt.close(); } catch (Exception ignored) { }
        }
        satGatt = null;
    }

    /** Writes one text line (UTF-8, newline added) to the box, in pieces that fit a BLE write. */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void writeSat(PluginCall call) {
        String line = call.getString("line");
        if (satGatt == null || satRx == null || !satReady || line == null) {
            call.reject("Satellite link not connected");
            return;
        }
        byte[] all = (line + "\n").getBytes(java.nio.charset.StandardCharsets.UTF_8);
        for (int i = 0; i < all.length; i += 160) {
            byte[] part = java.util.Arrays.copyOfRange(all, i, Math.min(all.length, i + 160));
            satEnqueue(() -> {
                boolean ok;
                if (satGatt == null) { satDone(); return; }
                if (Build.VERSION.SDK_INT >= 33) {
                    ok = satGatt.writeCharacteristic(satRx, part, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothGatt.GATT_SUCCESS;
                } else {
                    satRx.setValue(part);
                    satRx.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                    ok = satGatt.writeCharacteristic(satRx);
                }
                if (!ok) satDone();
            });
        }
        call.resolve();
    }

    private void emitSatState() {
        JSObject e = new JSObject();
        e.put("connected", satReady);
        e.put("name", satName);
        notifyListeners("satState", e);
    }

    /** Text from the box arrives in pieces; each complete line goes to the app. */
    private void satIncoming(byte[] value) {
        if (value == null) return;
        satBuf.append(new String(value, java.nio.charset.StandardCharsets.UTF_8));
        int nl;
        while ((nl = satBuf.indexOf("\n")) >= 0) {
            String line = satBuf.substring(0, nl).trim();
            satBuf.delete(0, nl + 1);
            if (line.isEmpty()) continue;
            JSObject e = new JSObject();
            e.put("line", line);
            main.post(() -> notifyListeners("satLine", e));
        }
        if (satBuf.length() > 4000) satBuf.setLength(0);
    }

    private final BluetoothGattCallback satCallback = new BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                main.post(() -> g.requestMtu(185));
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                satReady = false;
                main.post(() -> {
                    if (satConnectCall != null) {
                        satConnectCall.reject("The satellite link disconnected");
                        satConnectCall.release(getBridge());
                        satConnectCall = null;
                    }
                    emitSatState();
                });
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onMtuChanged(BluetoothGatt g, int mtu, int status) {
            main.post(g::discoverServices);
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            BluetoothGattService s = g.getService(SAT_SERVICE);
            if (s == null) {
                main.post(() -> {
                    if (satConnectCall != null) {
                        satConnectCall.reject("That device is not a Vigilens satellite link");
                        satConnectCall.release(getBridge());
                        satConnectCall = null;
                    }
                });
                return;
            }
            satRx = s.getCharacteristic(SAT_RX);
            BluetoothGattCharacteristic satTx = s.getCharacteristic(SAT_TX);
            satEnqueue(() -> {
                g.setCharacteristicNotification(satTx, true);
                BluetoothGattDescriptor d = satTx.getDescriptor(CCCD);
                boolean ok;
                if (d == null) ok = false;
                else if (Build.VERSION.SDK_INT >= 33) ok = g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == BluetoothGatt.GATT_SUCCESS;
                else {
                    d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    ok = g.writeDescriptor(d);
                }
                if (!ok) satDone();
            });
            satEnqueue(() -> {
                satReady = true;
                main.post(() -> {
                    if (satConnectCall != null) {
                        JSObject r = new JSObject();
                        r.put("name", satName);
                        satConnectCall.resolve(r);
                        satConnectCall.release(getBridge());
                        satConnectCall = null;
                    }
                    emitSatState();
                });
                satDone();
            });
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            satDone();
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            satDone();
        }

        @Override
        public void onCharacteristicChanged(@NonNull BluetoothGatt g, @NonNull BluetoothGattCharacteristic c, @NonNull byte[] value) {
            if (SAT_TX.equals(c.getUuid())) satIncoming(value);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            if (Build.VERSION.SDK_INT < 33 && SAT_TX.equals(c.getUuid())) satIncoming(c.getValue());
        }
    };
}
