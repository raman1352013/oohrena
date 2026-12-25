import { greyDots } from "./images.js";

const DOTS = 32;
const WAVES = 8;
/** COS[u][x]: wave u (0 = flat, 7 = quick) at dot x. */
const COS = Array.from({ length: WAVES }, (_, u) => Array.from({ length: DOTS }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * DOTS))));
/** With less than this between its darkest and lightest dot (0–255) a picture shows nothing to compare: one flat colour, a black night photo. */
const MIN_CONTRAST = 16;

/**
 * A 64-bit fingerprint of what a photo shows (pHash): the photo as 32 × 32 grey dots, its 64 slowest waves, one bit each —
 * stronger than the middle one? A copy that was saved again, sent over WhatsApp, made smaller or brighter, or cropped a little
 * stays within about 10 bits; two different photos are about 30 apart. Null when there is nothing to compare.
 */
export async function computePerceptualHash(photo: Buffer): Promise<string | null> {
  const dots = await greyDots(photo, DOTS);
  if (!dots || Math.max(...dots) - Math.min(...dots) < MIN_CONTRAST) return null;
  const waves: number[] = [];
  for (let v = 0; v < WAVES; v++) {
    for (let u = 0; u < WAVES; u++) {
      let sum = 0;
      for (let y = 0; y < DOTS; y++) for (let x = 0; x < DOTS; x++) sum += dots[y * DOTS + x]! * COS[u]![x]! * COS[v]![y]!;
      waves.push(sum);
    }
  }
  // The first wave is only how bright the photo is, so it stays out of the middle.
  const middle = waves.slice(1).sort((a, b) => a - b)[31]!;
  let bits = 0n;
  for (const w of waves) bits = (bits << 1n) | (w > middle ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}

export function hammingDistance(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    const valA = parseInt(hashA[i]!, 16);
    const valB = parseInt(hashB[i]!, 16);
    let xor = valA ^ valB;
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

export function arePhotosSimilar(hashA: string, hashB: string, threshold = 8): boolean {
  return hammingDistance(hashA, hashB) <= threshold;
}
