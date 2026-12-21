// Extract only unambiguous kWh-adjacent, positive values. The reviewer selects the month.
export function usageCandidates(raw: string) {
  const result = new Set<number>();
  const number = String.raw`((?:\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.\d{1,3})?)`;
  const unit = String.raw`\bk\s*w\s*h\b`;
  const valueThenUnit = new RegExp(
    String.raw`(?<![\d.,+\-=])${number}\s*${unit}`,
    "gi",
  );
  const unitThenValue = new RegExp(
    String.raw`${unit}\s*[:)]?\s*${number}(?![\d.,])`,
    "gi",
  );
  for (const line of raw.slice(0, 50000).split(/[\r\n]+/)) {
    if (/^[=+@<>-]|RM\s*\/?\s*kwh|\/\s*kwh/i.test(line.trim())) continue;
    for (const re of [valueThenUnit, unitThenValue]) {
      for (const match of line.matchAll(re)) {
        const n = Number(match[1].replaceAll(",", ""));
        if (n >= 0 && n <= 1e9) result.add(n);
      }
    }
    if (result.size >= 20) break;
  }
  return [...result].slice(0, 20);
}

export function imageDimensions(bytes: Uint8Array, mime: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    mime === "image/png" &&
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(12) === 0x49484452
  ) {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (
    mime === "image/jpeg" &&
    bytes.length >= 12 &&
    view.getUint16(0) === 0xffd8
  ) {
    let offset = 2;
    while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
      const marker = bytes[offset + 1];
      const len = view.getUint16(offset + 2);
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)
        return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
      if (len < 2 || marker === 0xda || marker === 0xd9) break;
      offset += len + 2;
    }
  }
  throw Error("Unsupported image");
}
