/**
 * Share passcodes: 4 digits, typed on a number pad, checked in constant time. Older links keep
 * their 6-character code (digits, or letters and digits with no 0 O 1 I L), and the gate still takes it.
 */
import { randomInt, timingSafeEqual } from "node:crypto";

/** The alphabet of the older letters-and-digits passcodes, still accepted on the links that have one. */
export const LEGACY_PASSCODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PASSCODE_LENGTH = 4;

export function newPasscode(): string {
  let out = "";
  for (let i = 0; i < PASSCODE_LENGTH; i++) out += String(randomInt(10));
  return out;
}

/** Digits only: the gate shows a number pad. False for an older letters-and-digits passcode. */
export const isDigitPasscode = (code: string): boolean => /^\d+$/.test(code);

/** What a person typed, made comparable: upper case, spaces and dashes dropped ("abc-def" → "ABCDEF"). */
export function normalisePasscode(input: string): string {
  return input.toUpperCase().replace(/[\s-]+/g, "");
}

export function passcodeMatches(typed: string, actual: string): boolean {
  const a = Buffer.from(normalisePasscode(typed));
  const b = Buffer.from(normalisePasscode(actual));
  // timingSafeEqual needs equal lengths; a wrong length is a mismatch that leaks only the length.
  return a.length === b.length && timingSafeEqual(a, b);
}

/** "4821" as it is; an older 6-character code in two halves ("123 456") for reading aloud. */
export function displayPasscode(code: string): string {
  return code.length > PASSCODE_LENGTH ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}
