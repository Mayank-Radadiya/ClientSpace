import { inflateSync } from "node:zlib";

export const MAX_SIGNATURE_BYTES = 512 * 1024;
const MAX_DIMENSION = 2048;
const PREFIX = "data:image/png;base64,";
export const MAX_SIGNATURE_DATA_URL_LENGTH =
  PREFIX.length + Math.ceil(MAX_SIGNATURE_BYTES / 3) * 4;
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function pngChecksum(data: Buffer) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function isSignaturePng(bytes: Buffer): boolean {
  if (
    bytes.length < 45 ||
    bytes.length > MAX_SIGNATURE_BYTES ||
    !bytes.subarray(0, 8).equals(PNG_MAGIC) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("ascii", 12, 16) !== "IHDR"
  )
    return false;

  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const channels = [1, 0, 3, 0, 2, 0, 4][bytes[25]!];
  if (
    !width ||
    !height ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    !channels ||
    bytes[24] !== 8 ||
    bytes[26] !== 0 ||
    bytes[27] !== 0 ||
    bytes[28] !== 0
  )
    return false;

  const chunks: Buffer[] = [];
  let ended = false;
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = bytes.readUInt32BE(offset);
    const payloadEnd = offset + 8 + length;
    if (payloadEnd + 4 > bytes.length) return false;
    if (
      pngChecksum(bytes.subarray(offset + 4, payloadEnd)) !==
      bytes.readUInt32BE(payloadEnd)
    )
      return false;
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (type === "IDAT") chunks.push(bytes.subarray(offset + 8, payloadEnd));
    if (type === "IEND") {
      ended = length === 0 && payloadEnd + 4 === bytes.length;
      break;
    }
    offset = payloadEnd + 4;
  }
  if (!ended || !chunks.length) return false;

  const rowBytes = width * channels + 1;
  try {
    const pixels = inflateSync(Buffer.concat(chunks), {
      maxOutputLength: rowBytes * height,
    });
    if (pixels.length !== rowBytes * height) return false;
    for (let row = 0; row < pixels.length; row += rowBytes) {
      if (pixels[row]! > 4) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function decodeSignaturePng(value: string): Buffer | null {
  if (value.length > MAX_SIGNATURE_DATA_URL_LENGTH || !value.startsWith(PREFIX))
    return null;
  const base64 = value.slice(PREFIX.length);
  const bytes = Buffer.from(base64, "base64");
  return bytes.toString("base64") === base64 && isSignaturePng(bytes)
    ? bytes
    : null;
}
