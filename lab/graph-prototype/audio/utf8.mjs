function scalarAt(text, index) {
  const first = text.charCodeAt(index);
  if (first >= 0xd800 && first <= 0xdbff) {
    const second = text.charCodeAt(index + 1);
    if (second >= 0xdc00 && second <= 0xdfff) {
      return { codePoint: 0x10000 + ((first - 0xd800) << 10) + second - 0xdc00, next: index + 2 };
    }
    return { codePoint: 0xfffd, next: index + 1 };
  }
  if (first >= 0xdc00 && first <= 0xdfff) return { codePoint: 0xfffd, next: index + 1 };
  return { codePoint: first, next: index + 1 };
}

function scalarByteLength(codePoint) {
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
}

/** UTF-8 encode with the TextEncoder USVString replacement behavior as fallback. */
export function encodeUtf8(text, { maxBytes = Infinity, TextEncoderConstructor = globalThis.TextEncoder } = {}) {
  if (typeof text !== "string") throw new TypeError("UTF-8 input must be a string.");
  let byteLength = 0;
  for (let index = 0; index < text.length;) {
    const scalar = scalarAt(text, index);
    byteLength += scalarByteLength(scalar.codePoint);
    if (byteLength > maxBytes) throw new RangeError(`UTF-8 input exceeds the ${maxBytes}-byte limit.`);
    index = scalar.next;
  }

  if (typeof TextEncoderConstructor === "function") {
    const encoded = new TextEncoderConstructor().encode(text);
    if (encoded.byteLength !== byteLength) throw new Error("TextEncoder returned an unexpected UTF-8 byte length.");
    return encoded;
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (let index = 0; index < text.length;) {
    const scalar = scalarAt(text, index);
    const codePoint = scalar.codePoint;
    if (codePoint <= 0x7f) {
      bytes[offset++] = codePoint;
    } else if (codePoint <= 0x7ff) {
      bytes[offset++] = 0xc0 | (codePoint >> 6);
      bytes[offset++] = 0x80 | (codePoint & 0x3f);
    } else if (codePoint <= 0xffff) {
      bytes[offset++] = 0xe0 | (codePoint >> 12);
      bytes[offset++] = 0x80 | ((codePoint >> 6) & 0x3f);
      bytes[offset++] = 0x80 | (codePoint & 0x3f);
    } else {
      bytes[offset++] = 0xf0 | (codePoint >> 18);
      bytes[offset++] = 0x80 | ((codePoint >> 12) & 0x3f);
      bytes[offset++] = 0x80 | ((codePoint >> 6) & 0x3f);
      bytes[offset++] = 0x80 | (codePoint & 0x3f);
    }
    index = scalar.next;
  }
  return bytes;
}
