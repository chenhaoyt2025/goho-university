import test from "node:test";
import assert from "node:assert/strict";
import { encodeUtf8 } from "../audio/utf8.mjs";

test("Worklet UTF-8 fallback matches TextEncoder for ASCII, Unicode and malformed surrogate pairs", () => {
  const nativeEncoder = new TextEncoder();
  for (const value of ["", "GOHO", "音色", "🚀🎛️", "before\ud800after", "before\udc00after", "\ud800\udc00"]) {
    assert.deepEqual(encodeUtf8(value, { TextEncoderConstructor: undefined }), nativeEncoder.encode(value));
  }
});

test("Worklet UTF-8 encoding enforces exact byte limits and rejects non-strings", () => {
  assert.equal(encodeUtf8("A音🚀", { TextEncoderConstructor: undefined }).byteLength, 8);
  assert.throws(() => encodeUtf8("音", { maxBytes: 2, TextEncoderConstructor: undefined }), RangeError);
  assert.throws(() => encodeUtf8(null, { TextEncoderConstructor: undefined }), TypeError);
});
