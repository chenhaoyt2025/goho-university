import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  crc16CcittFalse,
  decodeFrame,
  encodeFrame,
  encodeMessage,
  MessageAssembler,
  WEBUSB_PROTOCOL
} from "../webusb-protocol.mjs";
import { findGohoVendorInterface, findGohoVendorInterfaces, GraphProtocolClient, WebUSBTransport } from "../webusb-client.mjs";
import { PARAMETER_IDS } from "../module-catalog.mjs";

test("CRC-16/CCITT-FALSE matches the standard check vector", () => {
  assert.equal(crc16CcittFalse(new TextEncoder().encode("123456789")), 0x29b1);
});

test("single frame round trips the protocol header and JSON payload", () => {
  const frame = encodeFrame(1, 0x1234, 3, new TextEncoder().encode("{}"));
  assert.equal(frame.length, 12);
  assert.deepEqual(decodeFrame(frame), { version: 1, type: 1, transactionId: 0x1234, flags: 3, payload: new TextEncoder().encode("{}") });
});

test("encoder splits messages at 54 payload bytes and assembler rejoins them", () => {
  const value = { message: "x".repeat(150) };
  const text = JSON.stringify(value);
  const frames = encodeMessage(0x82, 7, value);
  assert.equal(frames.length, Math.ceil(new TextEncoder().encode(text).length / 54));
  assert.ok(frames.every((frame) => frame.length <= 64));
  const assembler = new MessageAssembler();
  let complete = null;
  for (const frame of frames) complete = assembler.push(frame) || complete;
  assert.equal(complete.type, 0x82);
  assert.equal(complete.transactionId, 7);
  assert.equal(new TextDecoder().decode(complete.payload), text);
});

test("frame CRC, payload length and fragment order are enforced", () => {
  const frame = encodeFrame(1, 1, 3, new TextEncoder().encode("{}"));
  frame[8] ^= 1;
  assert.throws(() => decodeFrame(frame), /CRC/);
  const assembler = new MessageAssembler();
  const laterFragment = encodeFrame(1, 1, 2, new TextEncoder().encode("x"));
  assert.throws(() => assembler.push(laterFragment), /without START/);
});

test("browser protocol exactly matches firmware handoff frame vectors", async () => {
  const vectors = JSON.parse(await readFile(new URL("../../../docs/goho/interop/tests/webusb_protocol_vectors.json", import.meta.url), "utf8"));
  for (const vector of vectors.vectors) {
    const expected = Uint8Array.from(vector.frame_hex.match(/../g), (byte) => Number.parseInt(byte, 16));
    const payload = Uint8Array.from(vector.payload_hex.match(/../g) || [], (byte) => Number.parseInt(byte, 16));
    const decoded = decodeFrame(expected);
    assert.equal(decoded.type, vector.message_type, vector.id);
    assert.equal(decoded.transactionId, vector.transaction_id, vector.id);
    assert.equal(decoded.flags, vector.flags, vector.id);
    assert.deepEqual(decoded.payload, payload, vector.id);
    assert.deepEqual(encodeFrame(vector.message_type, vector.transaction_id, vector.flags, payload), expected, vector.id);
  }
  const fragments = vectors.vectors.filter((vector) => vector.group === "fragmented");
  const assembler = new MessageAssembler();
  let result = null;
  for (const vector of fragments) {
    const frame = Uint8Array.from(vector.frame_hex.match(/../g), (byte) => Number.parseInt(byte, 16));
    result = assembler.push(frame) || result;
  }
  assert.ok(result);
  assert.equal(result.type, 4);
  assert.equal(result.transactionId, 0xabcd);
  assert.equal(new TextDecoder().decode(result.payload), JSON.stringify({ probe: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789" }));
});

test("message assembler rejects transaction changes and oversized payloads", () => {
  const assembler = new MessageAssembler();
  assembler.push(encodeFrame(1, 9, 1, new TextEncoder().encode("a")));
  assert.throws(() => assembler.push(encodeFrame(1, 10, 2, new TextEncoder().encode("b"))), /transaction ID/);
  assert.throws(() => encodeMessage(1, 1, "x".repeat(WEBUSB_PROTOCOL.maxMessageBytes + 1)), /2048/);
});

test("dynamic descriptor scan finds only the vendor bulk interface with the documented endpoints", () => {
  const config = { interfaces: [
    { interfaceNumber: 1, alternates: [{ alternateSetting: 0, interfaceClass: 1, endpoints: [{ endpointNumber: 5, direction: "out", type: "bulk" }] }] },
    { interfaceNumber: 4, alternates: [{ alternateSetting: 2, interfaceClass: 255, endpoints: [
      { endpointNumber: 5, direction: "out", type: "bulk" }, { endpointNumber: 5, direction: "in", type: "bulk" }
    ] }] }
  ] };
  assert.deepEqual(findGohoVendorInterface(config), { interfaceNumber: 4, alternateSetting: 2, outEndpoint: 5, inEndpoint: 5 });
  assert.equal(findGohoVendorInterface({ interfaces: [] }), null);
  const duplicate = { interfaces: [4, 6].map((interfaceNumber) => ({ interfaceNumber, alternates: [{ alternateSetting: 0, interfaceClass: 255, endpoints: [
    { endpointNumber: 5, direction: "out", type: "bulk" }, { endpointNumber: 5, direction: "in", type: "bulk" }
  ] }] })) };
  assert.equal(findGohoVendorInterfaces(duplicate).length, 2);
  assert.equal(findGohoVendorInterface(duplicate), null);
});

test("WebUSB open claims only the discovered vendor interface and transfers endpoint numbers", async () => {
  const calls = [];
  const configuration = { configurationValue: 1, interfaces: [
    { interfaceNumber: 0, alternates: [{ alternateSetting: 0, interfaceClass: 1, endpoints: [{ endpointNumber: 3, direction: "out", type: "isochronous" }] }] },
    { interfaceNumber: 7, alternates: [{ alternateSetting: 2, interfaceClass: 255, endpoints: [
      { endpointNumber: 5, direction: "out", type: "bulk" }, { endpointNumber: 5, direction: "in", type: "bulk" }
    ] }] }
  ] };
  const device = {
    vendorId: 0x0483,
    productId: 0x5740,
    productName: "GOHO Graph Prototype",
    opened: false,
    configuration: null,
    configurations: [configuration],
    async open() { this.opened = true; calls.push(["open"]); },
    async selectConfiguration(value) { this.configuration = configuration; calls.push(["configuration", value]); },
    async claimInterface(value) { calls.push(["claim", value]); },
    async selectAlternateInterface(iface, alternate) { calls.push(["alternate", iface, alternate]); },
    async transferOut(endpoint, data) { calls.push(["out", endpoint, data.byteLength]); return { status: "ok" }; },
    async transferIn(endpoint, length) { calls.push(["in", endpoint, length]); return { status: "ok", data: new DataView(Uint8Array.of(1, 2).buffer) }; },
    async releaseInterface(value) { calls.push(["release", value]); },
    async close() { this.opened = false; calls.push(["close"]); }
  };
  const transport = await WebUSBTransport.open(device);
  await transport.write(Uint8Array.of(3, 4));
  assert.deepEqual([...await transport.read()], [1, 2]);
  await transport.close();
  assert.deepEqual(transport.endpointInfo, { interfaceNumber: 7, alternateSetting: 2, outEndpoint: 5, inEndpoint: 5 });
  assert.ok(calls.some((call) => call[0] === "claim" && call[1] === 7));
  assert.ok(calls.some((call) => call[0] === "out" && call[1] === 5));
  assert.ok(calls.some((call) => call[0] === "in" && call[1] === 5));
  assert.equal(calls.some((call) => call[0] === "claim" && call[1] === 0), false);
  assert.ok(calls.some((call) => call[0] === "release" && call[1] === 7));
});

test("WebUSB rejects another GOHO USB product before opening or claiming it", async () => {
  let opened = false;
  const device = { vendorId: 0x0483, productId: 0x5740, productName: "GOHO Bennu", async open() { opened = true; } };
  await assert.rejects(WebUSBTransport.open(device), /Only 'GOHO Graph Prototype' is accepted/);
  assert.equal(opened, false);
});

test("WebUSB rejects multiple matching vendor interfaces before claiming any", async () => {
  let claims = 0;
  const matchingInterface = (interfaceNumber) => ({ interfaceNumber, alternates: [{ alternateSetting: 0, interfaceClass: 255, endpoints: [
    { endpointNumber: 5, direction: "out", type: "bulk" }, { endpointNumber: 5, direction: "in", type: "bulk" }
  ] }] });
  const configuration = { configurationValue: 1, interfaces: [matchingInterface(3), matchingInterface(8)] };
  const device = {
    vendorId: 0x0483,
    productId: 0x5740,
    productName: "GOHO Graph Prototype", opened: false, configuration, configurations: [configuration],
    async open() { this.opened = true; },
    async claimInterface() { claims += 1; },
    async close() { this.opened = false; }
  };
  await assert.rejects(WebUSBTransport.open(device), /exactly one vendor bulk interface/);
  assert.equal(claims, 0);
  assert.equal(device.opened, false);
});

class FakeTransport {
  constructor(handler) { this.handler = handler; this.incoming = []; this.assembler = new MessageAssembler(); this.closed = false; }
  async write(frame) {
    const request = this.assembler.push(frame);
    if (request) {
      const payload = JSON.parse(new TextDecoder().decode(request.payload));
      const response = await this.handler(request.type, payload);
      this.incoming.push(...encodeMessage(response.type ?? (request.type + 0x80), request.transactionId, response.body ?? {}));
    }
  }
  async read() {
    if (this.closed) throw new Error("closed");
    const frame = this.incoming.shift();
    if (!frame) throw new Error("unexpected empty fake transport");
    return frame;
  }
  async close() { this.closed = true; }
}

test("protocol client sends the v1 JSON commands and verifies HELLO board identity", async () => {
  const seen = [];
  const events = [];
  const transport = new FakeTransport(async (type, body) => {
    seen.push({ type, body });
    if (type === WEBUSB_PROTOCOL.request.hello) return { body: { board_id: "GOHO-H743", protocol_version: 1, app: { product_id: 16, name: "GOHO Graph Prototype", version: "0.1.0" } } };
    if (type === WEBUSB_PROTOCOL.request.validateConfig) return { body: { valid: true, error_code: 0 } };
    if (type === WEBUSB_PROTOCOL.request.applyConfig) return { body: { applied: true } };
    if (type === WEBUSB_PROTOCOL.request.saveConfig) return { body: { saved: true, status: "saved" } };
    if (type === WEBUSB_PROTOCOL.request.setParameter) return { body: { set: true } };
    return { body: { ok: true } };
  });
  const client = new GraphProtocolClient(transport, { onEvent: (event) => events.push(event) });
  const identity = await client.hello();
  assert.equal(identity.board_id, "GOHO-H743");
  const config = { schema_version: 1 };
  assert.deepEqual(await client.validateConfig(config), { valid: true, error_code: 0 });
  assert.deepEqual(await client.applyConfig(config), { applied: true });
  assert.deepEqual(await client.saveConfig(), { saved: true, status: "saved" });
  assert.deepEqual(await client.setParameter("osc1", "frequency_hz", 330), { set: true });
  await assert.rejects(client.setParameter("osc1", PARAMETER_IDS.frequency, 330), /short protocol parameter key/);
  assert.deepEqual(seen.map((entry) => entry.type), [1, 4, 5, 6, 7]);
  assert.deepEqual(seen[1].body, { config });
  assert.deepEqual(seen[4].body, { node_id: "osc1", parameter_id: "frequency_hz", value: 330 });
  assert.equal(events.length, 5);
  assert.equal(events[0].command, "HELLO");
  assert.equal(events[0].outcome, "ok");
  assert.ok(events[0].transaction_id > 0);
  assert.ok(events[0].duration_ms >= 0);
  assert.ok(events[0].request_frames > 0);
  assert.ok(events[0].response_frames > 0);
  assert.equal(Object.hasOwn(events[0], "payload"), false);
});

test("HELLO rejects a generic STM32 USB identity that is not GOHO-H743", async () => {
  const client = new GraphProtocolClient(new FakeTransport(async () => ({ body: { board_id: "unknown", protocol_version: 1 } })));
  await assert.rejects(client.hello(), /not a supported GOHO board/);
});

test("HELLO rejects a different app identity even when the board and protocol match", async () => {
  const client = new GraphProtocolClient(new FakeTransport(async () => ({ body: {
    board_id: "GOHO-H743", protocol_version: 1,
    app: { product_id: 1, name: "GOHO Bennu", version: "1.0.0" }
  } })));
  await assert.rejects(client.hello(), /HELLO identity mismatch/);
});

test("failed WebUSB exchanges retain their transaction and frame diagnostics", async () => {
  class BadCrcTransport extends FakeTransport {
    async write(frame) {
      await super.write(frame);
      if (this.incoming[0]) this.incoming[0][this.incoming[0].length - 1] ^= 0xff;
    }
  }
  const events = [];
  const client = new GraphProtocolClient(new BadCrcTransport(async () => ({ body: { board_id: "GOHO-H743", protocol_version: 1 } })), { onEvent: (event) => events.push(event) });
  await assert.rejects(client.hello(), /CRC/);
  assert.equal(events.length, 1);
  assert.equal(events[0].command, "HELLO");
  assert.equal(events[0].outcome, "error");
  assert.equal(events[0].transaction_id, 1);
  assert.equal(events[0].response_frames, 1);
  assert.match(events[0].error, /CRC/);
  assert.equal(events[0].error_kind, "crc_error");
});

test("rapid updates to one hardware parameter coalesce to the latest value", async () => {
  const seen = [];
  let releaseFirst;
  let markFirstStarted;
  const firstStarted = new Promise((resolve) => { markFirstStarted = resolve; });
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
  const transport = new FakeTransport(async (type, body) => {
    if (type === WEBUSB_PROTOCOL.request.setParameter) {
      seen.push(body.value);
      if (seen.length === 1) { markFirstStarted(); await firstGate; }
      return { body: { set: true, value: body.value } };
    }
    return { body: { ok: true } };
  });
  const client = new GraphProtocolClient(transport);
  const first = client.setParameter("osc1", "frequency_hz", 220);
  await firstStarted;
  const second = client.setParameter("osc1", "frequency_hz", 330);
  const third = client.setParameter("osc1", "frequency_hz", 440);
  releaseFirst();
  const results = await Promise.all([first, second, third]);
  assert.deepEqual(seen, [220, 440]);
  assert.deepEqual(results.map((result) => result.value), [440, 440, 440]);
});

test("staged commands retry only audio_busy with fresh transaction IDs", async () => {
  const requests = [];
  const requestAssembler = new MessageAssembler();
  const transport = new FakeTransport(async (type, body) => {
    if (type === WEBUSB_PROTOCOL.request.applyConfig && requests.filter((entry) => entry.type === type).length < 3) {
      return { type: WEBUSB_PROTOCOL.response.error, body: { error: "audio_busy" } };
    }
    if (type === WEBUSB_PROTOCOL.request.setParameter && requests.filter((entry) => entry.type === type).length < 2) {
      return { type: WEBUSB_PROTOCOL.response.error, body: { error: "audio_busy" } };
    }
    return { body: type === WEBUSB_PROTOCOL.request.applyConfig ? { applied: true } : { set: true, value: body.value } };
  });
  const originalWrite = transport.write.bind(transport);
  transport.write = async (frame) => {
    const request = requestAssembler.push(frame);
    if (request) requests.push({ type: request.type, transactionId: request.transactionId });
    return originalWrite(frame);
  };
  const client = new GraphProtocolClient(transport);
  assert.deepEqual(await client.applyConfig({ schema_version: 1 }), { applied: true });
  assert.deepEqual(await client.setParameter("osc1", "frequency_hz", 440), { set: true, value: 440 });
  const applyIds = requests.filter((entry) => entry.type === WEBUSB_PROTOCOL.request.applyConfig).map((entry) => entry.transactionId);
  const parameterIds = requests.filter((entry) => entry.type === WEBUSB_PROTOCOL.request.setParameter).map((entry) => entry.transactionId);
  assert.equal(applyIds.length, 3);
  assert.equal(new Set(applyIds).size, 3);
  assert.equal(parameterIds.length, 2);
  assert.equal(new Set(parameterIds).size, 2);
});

test("staged commands do not retry non-audio_busy device errors", async () => {
  let requests = 0;
  const client = new GraphProtocolClient(new FakeTransport(async () => {
    requests += 1;
    return { type: WEBUSB_PROTOCOL.response.error, body: { error: "invalid_config" } };
  }));
  await assert.rejects(client.applyConfig({ schema_version: 99 }), /invalid_config/);
  assert.equal(requests, 1);
});

test("mock hardware session covers identity, capabilities, config, validate, apply, parameter, controls and reconnect", async () => {
  const seen = [];
  const hardwareConfig = { schema_version: 1, source: { id: "osc-main" }, parallel: { chain_a: [], chain_b: [] }, post_merge: [], mappings: [] };
  const handler = async (type, body) => {
    seen.push({ type, body });
    if (type === WEBUSB_PROTOCOL.request.hello) return { body: { board_id: "GOHO-H743", protocol_version: 1, app: { product_id: 16, name: "GOHO Graph Prototype", version: "0.1.0" }, bootloader: { name: "goho bootloader", version: "0.0.1" } } };
    if (type === WEBUSB_PROTOCOL.request.capabilities) return { body: { nodes: [], parameters: [], controls: [{ id: "pot.k3" }], sample_rate_hz: 48000 } };
    if (type === WEBUSB_PROTOCOL.request.getConfig) return { body: hardwareConfig };
    if (type === WEBUSB_PROTOCOL.request.validateConfig) return { body: { valid: true, error_code: 0 } };
    if (type === WEBUSB_PROTOCOL.request.applyConfig) return { body: { applied: true } };
    if (type === WEBUSB_PROTOCOL.request.setParameter) return { body: { set: true } };
    if (type === WEBUSB_PROTOCOL.request.controlState) return { body: { controls: [{ id: "pot.k3", value: 0.5 }] } };
    return { body: {} };
  };
  const firstTransport = new FakeTransport(handler);
  const client = new GraphProtocolClient(firstTransport);
  assert.equal((await client.hello()).board_id, "GOHO-H743");
  assert.equal((await client.capabilities()).sample_rate_hz, 48000);
  assert.deepEqual(await client.getConfig(), hardwareConfig);
  assert.equal((await client.validateConfig(hardwareConfig)).valid, true);
  assert.equal((await client.applyConfig(hardwareConfig)).applied, true);
  assert.deepEqual(await client.getConfig(), hardwareConfig);
  assert.equal((await client.setParameter("osc-main", "frequency_hz", 440)).set, true);
  assert.deepEqual((await client.getControlState()).controls, [{ id: "pot.k3", value: 0.5 }]);
  assert.deepEqual(seen.map(({ type }) => type), [1, 2, 3, 4, 5, 3, 7, 8]);

  await firstTransport.close();
  const reconnected = new GraphProtocolClient(new FakeTransport(handler));
  assert.equal((await reconnected.hello()).board_id, "GOHO-H743");
});
