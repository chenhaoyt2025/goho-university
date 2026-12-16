// Read-only USB descriptor fallback for browsers that omit iInterface strings.
const GET_DESCRIPTOR = 0x06;
const DT_CONFIG = 2;
const DT_STRING = 3;

async function readDescriptor(device, type, number, length, index = 0) {
  const result = await device.controlTransferIn({
    requestType: 'standard', recipient: 'device', request: GET_DESCRIPTOR,
    value: (type << 8) | number, index,
  }, length);
  if (result.status !== 'ok' || !result.data || result.data.byteLength < 2) {
    throw new Error('USB 无法读取 DFU 描述符');
  }
  return result.data;
}

async function readString(device, number, language) {
  const header = await readDescriptor(device, DT_STRING, number, 2, language);
  const length = header.getUint8(0);
  if (header.getUint8(1) !== DT_STRING || length < 4 || length % 2) {
    throw new Error('DFU 字符串描述符无效');
  }
  const data = await readDescriptor(device, DT_STRING, number, length, language);
  if (data.byteLength !== length || data.getUint8(0) !== length || data.getUint8(1) !== DT_STRING) {
    throw new Error('DFU 字符串描述符不完整');
  }
  return data;
}

async function interfaceStringIndices(device, configurationIndex, configurationValue) {
  const head = await readDescriptor(device, DT_CONFIG, configurationIndex, 9);
  if (head.byteLength < 9 || head.getUint8(1) !== DT_CONFIG || head.getUint8(5) !== configurationValue) {
    throw new Error('DFU 配置描述符无效');
  }
  const size = head.getUint16(2, true);
  if (size < 9 || size > 4096) throw new Error('DFU 配置描述符长度无效');
  const data = await readDescriptor(device, DT_CONFIG, configurationIndex, size);
  if (data.byteLength !== size || data.getUint8(1) !== DT_CONFIG ||
      data.getUint16(2, true) !== size || data.getUint8(5) !== configurationValue) {
    throw new Error('DFU 配置描述符不完整');
  }
  const indices = new Map();
  for (let offset = 0; offset < size;) {
    if (offset + 2 > size) throw new Error('DFU 子描述符不完整');
    const length = data.getUint8(offset);
    if (length < 2 || offset + length > size) throw new Error('DFU 子描述符长度无效');
    if (data.getUint8(offset + 1) === 4 && length >= 9 &&
        data.getUint8(offset + 5) === 0xfe && data.getUint8(offset + 6) === 1 && data.getUint8(offset + 7) === 2) {
      const key = `${data.getUint8(offset + 2)}:${data.getUint8(offset + 3)}`;
      if (indices.has(key)) throw new Error('DFU 接口描述符重复');
      indices.set(key, data.getUint8(offset + 8));
    }
    offset += length;
  }
  return indices;
}

// Never infer the Flash layout from VID/PID, alternate number or image length.
export async function resolveRomFlashInterface(device, matches, accepts) {
  const explicit = matches.find(match => accepts(match.alternate.interfaceName || ''));
  if (explicit) return { ...explicit, memoryName: explicit.alternate.interfaceName };
  const unnamed = matches;
  if (unnamed.length) {
    const languageTable = await readString(device, 0, 0);
    const language = languageTable.getUint16(2, true);
    const configurations = new Map();
    for (const match of unnamed) {
      const value = match.configuration.configurationValue;
      if (!configurations.has(value)) {
        const index = device.configurations.findIndex(item => item.configurationValue === value);
        if (index < 0) throw new Error('DFU 配置未找到');
        configurations.set(value, await interfaceStringIndices(device, index, value));
      }
      const key = `${match.intf.interfaceNumber}:${match.alternate.alternateSetting}`;
      const iString = configurations.get(value).get(key);
      if (!iString) continue;
      const data = await readString(device, iString, language);
      const memoryName = new TextDecoder('utf-16le', { fatal: true })
        .decode(new Uint8Array(data.buffer, data.byteOffset + 2, data.byteLength - 2));
      if (accepts(memoryName)) return { ...match, memoryName };
    }
  }
  throw new Error('未读到与 Bennu Combo 匹配的 STM32 内部 Flash 布局，已阻止擦除');
}
