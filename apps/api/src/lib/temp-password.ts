import { randomInt } from "node:crypto";

/** Letters and digits that can't be mistaken for each other when read out (no 0/O, 1/l/I). */
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "@#$%&*!?-+=";
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

/**
 * One-time temporary password for an admin reset: 14 characters from the system's random source, with at least
 * one upper, lower, digit and symbol, so it meets the password policy. Shown once; only its hash is stored.
 */
export function newTemporaryPassword(length = 14): string {
  const pick = (set: string) => set[randomInt(set.length)]!;
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(ALL));
  // Fisher–Yates, so the required characters aren't always at the front.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}
