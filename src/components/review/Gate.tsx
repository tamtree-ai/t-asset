"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { unlockAction } from "@/app/review/[token]/actions";
import { LEGACY_PASSCODE_ALPHABET } from "@/lib/studio/passcode";

import { BrandMark } from "./BrandMark";

/**
 * The passcode gate, the only step before the room: the right code opens it, with no name or email
 * asked. `digits` is false only on a link made before digit passcodes, whose code has letters;
 * `length` is this link's code length (4 now, 6 on older links).
 */
export function Gate({ token, studioName, hasLogo, title, clientName, digits, length }: { token: string; studioName: string; hasLogo: boolean; title: string; clientName: string | null; digits: boolean; length: number }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Only what the code can contain; the rest of what a person pastes ("123-456", spaces) is dropped.
  const allowed = digits ? "0123456789" : LEGACY_PASSCODE_ALPHABET;
  const clean = (s: string) => [...s.toUpperCase()].filter((c) => allowed.includes(c)).join("").slice(0, length);

  return (
    <main className="stage flex flex-1 items-center justify-center px-4 py-10">
      <form
        className="flex w-full max-w-[400px] flex-col gap-6 rounded-2xl border border-room-line bg-room-surface p-7 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_12px_40px_rgb(0_0_0/0.06)]"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const r = await unlockAction(token, code);
            if (!r.ok) return setError(r.error);
            router.refresh();
          });
        }}
      >
        <BrandMark token={token} name={studioName} hasLogo={hasLogo} size="lg" />
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
          <p className="text-[14px] text-room-muted">{clientName ? `Prepared for ${clientName}. ` : ""}Enter the passcode you were sent to open it.</p>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="passcode" className="text-[13px] font-medium text-room-fg-2">
            Passcode
          </label>
          <input
            id="passcode"
            autoFocus
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode={digits ? "numeric" : "text"}
            pattern={digits ? "[0-9]*" : undefined}
            value={code}
            onChange={(e) => setCode(clean(e.target.value))}
            aria-invalid={!!error}
            aria-describedby={error ? "passcode-error passcode-hint" : "passcode-hint"}
            placeholder={digits ? "0".repeat(length) : "ABC234"}
            className="num h-12 rounded-xl border border-room-line bg-room-bg px-4 text-center text-[22px] tracking-[0.35em] text-room-fg placeholder:text-room-muted/50"
          />
          <p id="passcode-hint" className="text-[12px] text-room-muted">
            {digits ? `${length} digits.` : "6 letters and numbers. Passcodes never use 0, 1, I, L or O, so they can’t be misread."}
          </p>
          {error && (
            <p id="passcode-error" role="alert" className="text-[13px] text-[#b42318]">
              {error}
            </p>
          )}
        </div>
        <button type="submit" disabled={pending || code.length < length} className="h-11 rounded-xl bg-brand text-[14px] font-semibold text-brand-ink hover:bg-brand-hover disabled:opacity-50">
          {pending ? "Checking…" : "Open the review"}
        </button>
      </form>
    </main>
  );
}
