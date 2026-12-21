// Translate only the engine's fixed strings. Object names stay in the user's language.
const messages = new Map([
  [
    "Check dimensions, spacing, tilt or design size.",
    "Semak ukuran, jarak, kecondongan atau saiz reka bentuk.",
  ],
  [
    "Search limit reached. Split the site into smaller designs.",
    "Had carian dicapai. Bahagikan tapak kepada reka bentuk yang lebih kecil.",
  ],
  [
    "Requested quantity not reached. Review face dimensions, orientation, setbacks, exclusions and spacing.",
    "Jumlah panel yang diminta tidak tercapai. Semak ukuran permukaan bumbung, orientasi, jarak tepi, halangan dan jarak antara panel.",
  ],
  [
    "Locked count exceeds target. Unlock modules or raise the quantity.",
    "Jumlah panel yang dikunci melebihi sasaran. Buka kunci panel atau tambah jumlah yang diminta.",
  ],
  [
    "No in-budget array. Check costs and locks.",
    "Tiada susun atur yang menepati bajet. Semak kos dan panel yang dikunci.",
  ],
  [
    "No viable payback found. Showing a capacity candidate.",
    "Tiada tempoh pulangan yang sesuai. Paparan menunjukkan pilihan berdasarkan kapasiti.",
  ],
  [
    "Engine stopped. Check geometry and local assets.",
    "Enjin pengiraan terhenti. Semak geometri dan fail tempatan.",
  ],
  ["Calculation unavailable", "Pengiraan tidak tersedia."],
]);

const objectMessages = new Map([
  [
    "setbacks and exclusions leave no usable area.",
    "Tiada ruang yang boleh digunakan selepas mengambil kira jarak tepi dan halangan.",
  ],
  [
    "overlaps a previous face. Remove the overlap to include this face.",
    "Permukaan ini bertindih dengan permukaan sebelumnya. Buang pertindihan untuk memasukkan permukaan ini dalam pengiraan.",
  ],
  [
    "fix crossing edges, duplicate vertices or invalid face settings.",
    "Betulkan garisan yang bersilang, bucu berulang atau tetapan permukaan yang tidak sah.",
  ],
  [
    "fix exclusion geometry or buffer before placing modules.",
    "Betulkan bentuk halangan atau jarak penampan sebelum meletakkan panel.",
  ],
]);

export function issueText(message: string, bm: boolean): string {
  if (!bm) return message;
  const translated = messages.get(message);
  if (translated) return translated;
  const split = message.lastIndexOf(": ");
  if (split > 0) {
    const detail = objectMessages.get(message.slice(split + 2));
    if (detail) return message.slice(0, split) + " · " + detail;
  }
  const locks =
    /^(\d+) conflicting lock\(s\) excluded\. Check dimensions, clearance and face alignment\.$/.exec(
      message,
    );
  if (locks)
    return `${locks[1]} panel yang dikunci tidak disertakan kerana kedudukannya bercanggah. Semak ukuran, ruang bebas dan penjajaran permukaan bumbung.`;
  return message;
}
