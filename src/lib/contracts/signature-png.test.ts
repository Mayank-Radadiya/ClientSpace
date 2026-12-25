import { expect, it } from "vitest";
import { isSignaturePng } from "./signature-png";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==",
  "base64",
);
const header = png.subarray(8, 33);
function insert(offset: number, bytes: Buffer): Buffer {
  return Buffer.concat([png.subarray(0, offset), bytes, png.subarray(offset)]);
}

it("accepts a structurally valid canvas signature", () => {
  expect(isSignaturePng(png)).toBe(true);
});

it.each([
  ["duplicate IHDR before IDAT", insert(33, header)],
  ["duplicate IHDR after IDAT", insert(png.length - 12, header)],
  ["missing IEND", png.subarray(0, -12)],
  ["trailing data", insert(png.length, Buffer.from([0]))],
  ["invalid chunk CRC", Buffer.from(png).fill(0, png.length - 1)],
  ["invalid chunk length", Buffer.from(png).fill(255, 33, 37)],
] as const)("rejects %s", (_label, bytes) => {
  expect(isSignaturePng(bytes)).toBe(false);
});
