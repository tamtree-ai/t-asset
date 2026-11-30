import { describe, expect, it } from "vitest";

import { displayPasscode, isDigitPasscode, LEGACY_PASSCODE_ALPHABET, newPasscode, normalisePasscode, PASSCODE_LENGTH, passcodeMatches } from "./passcode";

describe("passcode", () => {
  it("keeps the older alphabet free of look-alike characters", () => {
    for (const bad of ["0", "O", "1", "I", "L"]) expect(LEGACY_PASSCODE_ALPHABET).not.toContain(bad);
    expect(new Set(LEGACY_PASSCODE_ALPHABET).size).toBe(LEGACY_PASSCODE_ALPHABET.length);
  });

  it("makes 4 digits, and a different code each time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = newPasscode();
      expect(code).toHaveLength(PASSCODE_LENGTH);
      expect(code).toMatch(/^\d{4}$/);
      expect(isDigitPasscode(code)).toBe(true);
      seen.add(code);
    }
    expect(seen.size).toBeGreaterThan(150);
  });

  it("tells a digit passcode from an older letters-and-digits one", () => {
    expect(isDigitPasscode("0429")).toBe(true);
    expect(isDigitPasscode("042917")).toBe(true);
    expect(isDigitPasscode("ABC234")).toBe(false);
  });

  it("accepts what a person types: any case, spaces, a dash", () => {
    expect(normalisePasscode(" abc-d ef ")).toBe("ABCDEF");
    expect(passcodeMatches("abc def", "ABCDEF")).toBe(true);
    expect(passcodeMatches("abc-def", "ABCDEF")).toBe(true);
  });

  it("rejects a wrong, short, long or empty code without throwing on the length difference", () => {
    expect(passcodeMatches("ABCDEG", "ABCDEF")).toBe(false);
    expect(passcodeMatches("ABC", "ABCDEF")).toBe(false);
    expect(passcodeMatches("ABCDEFG", "ABCDEF")).toBe(false);
    expect(passcodeMatches("", "ABCDEF")).toBe(false);
  });

  it("shows a 4-digit code as it is, and an older 6-character one in two halves", () => {
    expect(displayPasscode("0429")).toBe("0429");
    expect(displayPasscode("042917")).toBe("042 917");
    expect(displayPasscode("ABCDEF")).toBe("ABC DEF");
  });
});
