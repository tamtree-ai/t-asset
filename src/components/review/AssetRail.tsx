"use client";

import { useEffect, useRef } from "react";

import { fileUrl, type RoomAssetView, type VersionStatus } from "./types";

/** Where an asset stands, from the newest version of each of its options: any approval wins, then any change request. */
export function assetStatus(a: RoomAssetView): VersionStatus {
  const latest = a.variations.map((v) => v.versions[v.versions.length - 1]!.status);
  if (latest.includes("approved")) return "approved";
  if (latest.includes("changes_requested")) return "changes_requested";
  return "in_review";
}

const DOT: Record<VersionStatus, { cls: string; label: string }> = {
  approved: { cls: "bg-[#12b76a]", label: "Approved" },
  changes_requested: { cls: "bg-[#f79009]", label: "Changes requested" },
  in_review: { cls: "bg-room-muted/50", label: "To review" },
};

/**
 * Every asset in the review, down the left: a thumbnail, its title and where it stands, so the client
 * sees how many there are and how far they have got, and moves to any of them in one click.
 */
export function AssetRail({ assets, currentId, audience, token, onPick }: { assets: RoomAssetView[]; currentId: string; audience: "client" | "owner"; token: string | null; onPick: (id: string) => void }) {
  const done = assets.filter((a) => assetStatus(a) !== "in_review").length;
  const list = useRef<HTMLOListElement>(null);

  // Keep the current one in view when it changes from the keyboard or the next/previous buttons.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("[aria-current='true']")?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  return (
    <nav aria-label="Assets" className="hidden min-h-0 w-[208px] shrink-0 flex-col border-r border-room-line bg-room-surface md:flex">
      <div className="flex items-baseline justify-between gap-2 px-4 pb-2 pt-4">
        <h2 className="text-[13px] font-semibold">
          Assets <span className="num font-normal text-room-muted">{assets.length}</span>
        </h2>
        <span className="num text-[11.5px] text-room-muted">{done} of {assets.length} reviewed</span>
      </div>
      <ol ref={list} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
        {assets.map((a, i) => {
          const v = a.variations[0]!.versions[a.variations[0]!.versions.length - 1]!;
          const status = DOT[assetStatus(a)];
          const current = a.id === currentId;
          return (
            <li key={a.id}>
              <button
                type="button"
                aria-current={current}
                onClick={() => onPick(a.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors ${current ? "bg-room-raised ring-1 ring-brand" : "hover:bg-room-raised"}`}
              >
                <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-room-bg">
                  {v.file.processing === "ready" ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a signed redirect, not an optimisable static image
                    <img src={fileUrl(audience, token, v.file.id, "thumb")} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <span className="text-[10px] text-room-muted">…</span>
                  )}
                  <span className="num absolute left-0.5 top-0.5 rounded bg-black/55 px-1 text-[9.5px] font-semibold leading-[14px] text-white">{i + 1}</span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className={`truncate text-[12.5px] ${current ? "font-semibold text-room-fg" : "text-room-fg-2"}`}>{a.title}</span>
                  <span className="flex items-center gap-1.5 text-[11px] text-room-muted">
                    <span aria-hidden className={`size-1.5 rounded-full ${status.cls}`} />
                    {status.label}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
