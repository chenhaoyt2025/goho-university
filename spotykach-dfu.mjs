// Fixed firmware targets. No user-supplied addresses, images or erase commands.
export const SPOTYKACH_BOOT = Object.freeze({
  id: 'spotykach-boot-v2', label: '烧录 Spotykach Bootloader · V2',
  url: 'https://raw.githubusercontent.com/Synthux-Academy/Spotykach/v1.4.1/bootloader-spotykach-v2.bin',
  sizeBytes: 93640, sha256: 'aed25c888b7676bf0bc37a87c743ca9cbb40257b8ab4ed318addcfa122377e56',
});
export const SPOTYKACH_QSPI = '@Flash /0x90000000/64*4Kg/0x90040000/60*64Kg/0x90400000/60*64Kg';

export function spotykachDfuPlan({ boot, memoryName, segments, bytes, transferSize }) {
  const base = boot ? 0x08000000 : 0x90040000;
  const sector = boot ? 0x20000 : 0x10000;
  const limit = base + (boot ? sector : 4 * sector);
  if (!Number.isInteger(transferSize) || transferSize < 256 || transferSize > 4096 || transferSize % 32
    || !(bytes instanceof Uint8Array) || bytes.length < 8 || bytes.length % 4
    || base + bytes.length > limit) throw new Error('固件大小或 DFU 传输参数不匹配，未擦除。');
  if (boot ? !/^@Internal Flash\s*\//i.test(memoryName || '')
    : String(memoryName).replace(/\s/g, '') !== SPOTYKACH_QSPI.replace(/\s/g, '')) {
    throw new Error('DFU Flash 布局与所选 Spotykach 固件不匹配，未擦除。');
  }
  const erase = [];
  for (let address = base; address < base + bytes.length; address += sector) {
    if (!segments.some(s => s.erasable && s.size === sector && s.start <= address
      && address + sector <= s.end && (address - s.start) % sector === 0)) {
      throw new Error('DFU 目标扇区未确认，未擦除。');
    }
    erase.push(address);
  }
  const reset = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
  const execBase = boot ? base : 0x24000000;
  if (!(reset & 1) || reset < execBase || reset >= execBase + bytes.length) {
    throw new Error('Spotykach 固件启动地址无效，未擦除。');
  }
  return { base, erase, transferSize };
}

// DfuSe commands 0x41 and 0x21 are addressed. Never issue a mass erase.
export async function writeSpotykachDfu({ plan, bytes, check, command, download, awaitIdle, onStage }) {
  check();
  onStage('正在擦除目标扇区，请勿拔线', 0);
  for (const address of plan.erase) {
    check();
    await command(0x41, address);
  }
  check();
  await command(0x21, plan.base);
  for (let offset = 0, block = 2; offset < bytes.length; offset += plan.transferSize, block++) {
    check();
    const chunk = bytes.subarray(offset, offset + plan.transferSize);
    await download(block, chunk);
    await awaitIdle();
    const percent = Math.round(Math.min(offset + chunk.length, bytes.length) * 100 / bytes.length);
    onStage(`正在写入：${percent}%`, percent);
  }
  check();
  await command(0x21, plan.base);
  check();
  await download(0, new Uint8Array());
}
