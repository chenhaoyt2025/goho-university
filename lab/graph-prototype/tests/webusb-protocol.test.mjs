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
import { findGohoVendorInterface, GraphProtocolClient } from "../webusb-client.mjs";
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
}

test("protocol client sends the v1 JSON commands and verifies HELLO board identity", async () => {
  const seen = [];
  const transport = new FakeTransport(async (type, body) => {
    seen.push({ type, body });
    if (type === WEBUSB_PROTOCOL.request.hello) return { body: { board_id: "GOHO-H743", protocol_version: 1, app: { name: "GOHO Test" } } };
    if (type === WEBUSB_PROTOCOL.request.validateConfig) return { body: { valid: true, error_code: 0 } };
    if (type === WEBUSB_PROTOCOL.request.applyConfig) return { body: { applied: true } };
    if (type === WEBUSB_PROTOCOL.request.saveConfig) return { body: { saved: true, status: "saved" } };
    if (type === WEBUSB_PROTOCOL.request.setParameter) return { body: { set: true } };
    return { body: { ok: true } };
  });
  const client = new GraphProtocolClient(transport);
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
});

test("HELLO rejects a generic STM32 USB identity that is not GOHO-H743", async () => {
  const client = new GraphProtocolClient(new FakeTransport(async () => ({ body: { board_id: "unknown", protocol_version: 1 } })));
  await assert.rejects(client.hello(), /not a supported GOHO board/);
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
