export const WEBUSB_PROTOCOL = Object.freeze({
  version: 1,
  maxFrameBytes: 64,
  headerBytes: 8,
  trailerBytes: 2,
  maxPayloadPerFrame: 54,
  maxMessageBytes: 2048,
  partialTimeoutMs: 1000,
  request: Object.freeze({ hello: 0x01, capabilities: 0x02, getConfig: 0x03, validateConfig: 0x04, applyConfig: 0x05, saveConfig: 0x06, setParameter: 0x07, controlState: 0x08 }),
  response: Object.freeze({ hello: 0x81, capabilities: 0x82, getConfig: 0x83, validateConfig: 0x84, applyConfig: 0x85, saveConfig: 0x86, setParameter: 0x87, controlState: 0x88, error: 0x7f })
});

const START = 1;
const END = 2;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function crc16CcittFalse(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function encodeFrame(type, transactionId, flags, payload = new Uint8Array()) {
  if (!(payload instanceof Uint8Array)) payload = new Uint8Array(payload);
  if (payload.length > WEBUSB_PROTOCOL.maxPayloadPerFrame) throw new RangeError("Frame payload exceeds 54 bytes.");
  if (!Number.isInteger(type) || type < 0 || type > 255) throw new RangeError("Message type must be a byte.");
  if (!Number.isInteger(transactionId) || transactionId < 0 || transactionId > 0xffff) throw new RangeError("Transaction ID must be uint16.");
  if ((flags & ~(START | END)) !== 0) throw new RangeError("Reserved frame flags must be zero.");
  const frame = new Uint8Array(WEBUSB_PROTOCOL.headerBytes + payload.length + WEBUSB_PROTOCOL.trailerBytes);
  frame[0] = 0x47;
  frame[1] = 0x48;
  frame[2] = WEBUSB_PROTOCOL.version;
  frame[3] = type;
  frame[4] = transactionId & 0xff;
  frame[5] = transactionId >>> 8;
  frame[6] = flags;
  frame[7] = payload.length;
  frame.set(payload, WEBUSB_PROTOCOL.headerBytes);
  const crc = crc16CcittFalse(frame.subarray(0, frame.length - 2));
  frame[frame.length - 2] = crc & 0xff;
  frame[frame.length - 1] = crc >>> 8;
  return frame;
}

export function decodeFrame(input) {
  const frame = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (frame.length < 10 || frame.length > WEBUSB_PROTOCOL.maxFrameBytes) throw new Error("Invalid WebUSB frame length.");
  if (frame[0] !== 0x47 || frame[1] !== 0x48) throw new Error("Invalid WebUSB frame magic.");
  if (frame[2] !== WEBUSB_PROTOCOL.version) throw new Error(`Unsupported WebUSB protocol version ${frame[2]}.`);
  if ((frame[6] & ~(START | END)) !== 0) throw new Error("Reserved WebUSB frame flags are set.");
  const payloadLength = frame[7];
  if (payloadLength > WEBUSB_PROTOCOL.maxPayloadPerFrame || frame.length !== 10 + payloadLength) throw new Error("WebUSB frame payload length does not match.");
  const expected = crc16CcittFalse(frame.subarray(0, frame.length - 2));
  const actual = frame[frame.length - 2] | (frame[frame.length - 1] << 8);
  if (expected !== actual) throw new Error("WebUSB frame CRC mismatch.");
  return {
    version: frame[2], type: frame[3], transactionId: frame[4] | (frame[5] << 8), flags: frame[6],
    payload: frame.slice(WEBUSB_PROTOCOL.headerBytes, frame.length - WEBUSB_PROTOCOL.trailerBytes)
  };
}

export function encodeMessage(type, transactionId, value) {
  const bytes = encoder.encode(typeof value === "string" ? value : JSON.stringify(value));
  if (bytes.length > WEBUSB_PROTOCOL.maxMessageBytes) throw new RangeError("WebUSB message exceeds 2048 bytes.");
  const frames = [];
  for (let offset = 0; offset < bytes.length || (bytes.length === 0 && offset === 0); offset += WEBUSB_PROTOCOL.maxPayloadPerFrame) {
    const end = Math.min(bytes.length, offset + WEBUSB_PROTOCOL.maxPayloadPerFrame);
    const flags = (offset === 0 ? START : 0) | (end === bytes.length ? END : 0);
    frames.push(encodeFrame(type, transactionId, flags, bytes.subarray(offset, end)));
    if (bytes.length === 0) break;
  }
  return frames;
}

export class MessageAssembler {
  #active = null;

  push(frameBytes, now = Date.now()) {
    if (this.#active && now - this.#active.startedAt > WEBUSB_PROTOCOL.partialTimeoutMs) {
      this.#active = null;
      throw new Error("WebUSB fragmented message timed out.");
    }
    const frame = decodeFrame(frameBytes);
    const starts = Boolean(frame.flags & START);
    const ends = Boolean(frame.flags & END);
    if (starts) {
      if (this.#active) throw new Error("Unexpected START frame before previous message ended.");
      this.#active = { type: frame.type, transactionId: frame.transactionId, startedAt: now, chunks: [], length: 0 };
    } else if (!this.#active) {
      throw new Error("Fragment received without START frame.");
    }
    const active = this.#active;
    if (frame.type !== active.type || frame.transactionId !== active.transactionId) {
      this.#active = null;
      throw new Error("Fragment type or transaction ID changed inside a message.");
    }
    active.length += frame.payload.length;
    if (active.length > WEBUSB_PROTOCOL.maxMessageBytes) {
      this.#active = null;
      throw new Error("WebUSB reassembled message exceeds 2048 bytes.");
    }
    active.chunks.push(frame.payload);
    if (!ends) return null;
    const payload = new Uint8Array(active.length);
    let offset = 0;
    for (const chunk of active.chunks) { payload.set(chunk, offset); offset += chunk.length; }
    this.#active = null;
    return { type: active.type, transactionId: active.transactionId, payload };
  }

  reset() { this.#active = null; }
}

export function decodeJsonMessage(message) {
  const text = decoder.decode(message.payload);
  try { return JSON.parse(text); }
  catch (error) { throw new Error(`Invalid JSON in WebUSB response: ${error.message}`); }
}
