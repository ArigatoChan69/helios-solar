import { imageDimensions } from "./sim/bill";

// Check encoded dimensions before invoking the browser's image decoders.
function webp(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  if (v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57454250)
    throw Error("Invalid WebP");
  const chunk = v.getUint32(12);
  if (chunk === 0x56503858) {
    if (b[20] & 2) throw Error("Animated WebP");
    const u24 = (i: number) => v.getUint16(i, true) + b[i + 2] * 65536;
    return [1 + u24(24), 1 + u24(27)];
  }
  if (chunk === 0x5650384c && b[20] === 0x2f) {
    const flags = v.getUint32(21, true);
    return [1 + (flags & 16383), 1 + ((flags >>> 14) & 16383)];
  }
  if (chunk === 0x56503820 && b[23] === 0x9d && b[24] === 1 && b[25] === 42)
    return [v.getUint16(26, true) & 16383, v.getUint16(28, true) & 16383];
  throw Error("Invalid image");
}
export function checkImage(bytes: Uint8Array, type: string) {
  const [w, h] =
    type === "image/webp" ? webp(bytes) : imageDimensions(bytes, type);
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w * h > 25e6 ||
    Math.max(w, h) > 12000 ||
    Math.min(w, h) < 32
  )
    throw Error("Image dimensions");
  return { w, h };
}
export async function checkPlan(image: string) {
  const [header, encoded] = image.split(",");
  const type = header.slice(5, -7);
  const data = Uint8Array.from(atob(encoded), (s) => s.charCodeAt(0));
  checkImage(data, type);
  const bitmap = await createImageBitmap(new Blob([data], { type }));
  bitmap.close();
}
