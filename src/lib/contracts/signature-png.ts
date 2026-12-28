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

function paeth(left: number, above: number, diagonal: number) {
  const estimate = left + above - diagonal;
  const distanceLeft = Math.abs(estimate - left);
  const distanceAbove = Math.abs(estimate - above);
  const distanceDiagonal = Math.abs(estimate - diagonal);
  if (distanceLeft <= distanceAbove && distanceLeft <= distanceDiagonal)
    return left;
  return distanceAbove <= distanceDiagonal ? above : diagonal;
}

function hasVisibleInk(
  pixels: Buffer,
  rowBytes: number,
  channels: number,
  transparency: Buffer | undefined,
): boolean {
  const colors = channels >= 3 ? 3 : 1;
  for (let row = 0; row < pixels.length; row += rowBytes) {
    const filter = pixels[row];
    for (let i = row + 1; i < row + rowBytes; i++) {
      const hasLeft = i > row + channels;
      const left = hasLeft ? pixels[i - channels]! : 0;
      const above = row ? pixels[i - rowBytes]! : 0;
      const diagonal = row && hasLeft ? pixels[i - rowBytes - channels]! : 0;
      let predictor = 0;
      switch (filter) {
        case 1:
          predictor = left;
          break;
        case 2:
          predictor = above;
          break;
        case 3:
          predictor = (left + above) >> 1;
          break;
        case 4:
          predictor = paeth(left, above, diagonal);
          break;
      }
      pixels[i] = (pixels[i]! + predictor) & 0xff;
    }

    for (let i = row + 1; i < row + rowBytes; i += channels) {
      let darkest = pixels[i]!;
      let matchesTransparentColor = !!transparency;
      for (let color = 0; color < colors; color++) {
        const sample = pixels[i + color]!;
        darkest = Math.min(darkest, sample);
        matchesTransparentColor &&= sample === transparency?.[color * 2 + 1];
      }
      const alpha =
        channels > colors
          ? pixels[i + colors]!
          : matchesTransparentColor
            ? 0
            : 255;
      // Compare the visible pixel against white, the background of the signed PDF.
      if (alpha * (255 - darkest) >= 16 * 255) return true;
    }
  }
  return false;
}

/** Validate the format of a stored signature, including historical PNGs. */
export function isSignaturePng(
  bytes: Buffer,
  requireVisibleInk = false,
): boolean {
  if (
    bytes.length < 45 ||
    bytes.length > MAX_SIGNATURE_BYTES ||
    !bytes.subarray(0, 8).equals(PNG_MAGIC) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("latin1", 12, 16) !== "IHDR"
  )
    return false;

  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const colorType = bytes[25]!;
  const channels = [1, 0, 3, 0, 2, 0, 4][colorType];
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
  const metadata = new Set<string>();
  let transparency: Buffer | undefined;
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
    const type = bytes.toString("latin1", offset + 4, offset + 8);
    const payload = bytes.subarray(offset + 8, payloadEnd);
    if (type === "IHDR") {
      if (offset !== PNG_MAGIC.length || length !== 13) return false;
    } else if (type === "IDAT") {
      chunks.push(payload);
    } else if (type === "IEND") {
      ended = length === 0 && payloadEnd + 4 === bytes.length;
      break;
    } else {
      // Accept the still-image metadata used by canvas encoders. Reject unknown
      // chunks, duplicates, and chunks that interrupt the compressed image data.
      if (
        chunks.length ||
        metadata.has(type) ||
        !validCanvasMetadata(type, payload, colorType, channels, metadata)
      )
        return false;
      metadata.add(type);
      if (type === "tRNS") transparency = payload;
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
    return (
      !requireVisibleInk ||
      hasVisibleInk(pixels, rowBytes, channels, transparency)
    );
  } catch {
    return false;
  }
}

function validCanvasMetadata(
  type: string,
  data: Buffer,
  colorType: number,
  channels: number,
  seen: Set<string>,
): boolean {
  if (
    seen.has("PLTE") &&
    ["gAMA", "cHRM", "sRGB", "sBIT", "iCCP"].includes(type)
  )
    return false;
  switch (type) {
    case "PLTE":
      return (
        !seen.has("tRNS") &&
        (colorType === 2 || colorType === 6) &&
        data.length > 0 &&
        data.length <= 768 &&
        data.length % 3 === 0
      );
    case "gAMA":
      return data.length === 4 && data.readUInt32BE(0) > 0;
    case "cHRM":
      return (
        data.length === 32 &&
        [0, 8, 16, 24].every(
          (offset) =>
            data.readUInt32BE(offset) + data.readUInt32BE(offset + 4) <=
            100_000,
        )
      );
    case "sRGB":
      return !seen.has("iCCP") && data.length === 1 && data[0]! <= 3;
    case "pHYs":
      return data.length === 9 && data[8]! <= 1;
    case "sBIT":
      return (
        data.length === channels && data.every((bits) => bits >= 1 && bits <= 8)
      );
    case "tRNS":
      return (
        ((colorType === 0 && data.length === 2) ||
          (colorType === 2 && data.length === 6)) &&
        data.every((byte, index) => index % 2 !== 0 || byte === 0)
      );
    case "iCCP": {
      if (seen.has("sRGB")) return false;
      const separator = data.indexOf(0);
      if (separator < 1 || separator > 79 || data[separator + 1] !== 0)
        return false;
      const name = data.toString("latin1", 0, separator);
      if (
        !/^[\x20-\x7e\xa1-\xff]+$/.test(name) ||
        name.startsWith(" ") ||
        name.endsWith(" ") ||
        name.includes("  ")
      )
        return false;
      try {
        const profile = inflateSync(data.subarray(separator + 2), {
          maxOutputLength: MAX_SIGNATURE_BYTES,
        });
        return (
          profile.length >= 132 &&
          profile.readUInt32BE(0) === profile.length &&
          profile.toString("latin1", 36, 40) === "acsp" &&
          profile.toString("latin1", 16, 20) ===
            (channels < 3 ? "GRAY" : "RGB ")
        );
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

export function decodeSignaturePng(value: string): Buffer | null {
  if (value.length > MAX_SIGNATURE_DATA_URL_LENGTH || !value.startsWith(PREFIX))
    return null;
  const base64 = value.slice(PREFIX.length);
  const bytes = Buffer.from(base64, "base64");
  return bytes.toString("base64") === base64 && isSignaturePng(bytes, true)
    ? bytes
    : null;
}
