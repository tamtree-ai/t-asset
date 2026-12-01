/**
 * The activity log (plan §5.2). Written by every service that changes something a client or the
 * studio should see. It is also the hooks outbox: an event a push hook wants is queued for it and
 * sent after the response (services/hooks/deliver.ts).
 */
import "server-only";

import { and, desc, eq, notInArray } from "drizzle-orm";

import { db, schema } from "@/db";

import { dispatchAfterResponse, queueDeliveries } from "../hooks/deliver";

export type EventType =
  | "share.created"
  | "share.revoked"
  | "version.uploaded"
  | "version.released"
  | "comment.added"
  | "comment.replied"
  | "comment.resolved"
  | "comment.reopened"
  | "comment.hidden"
  | "decision.approved"
  | "decision.changes_requested"
  | "reviewer.joined"
  | "share.opened"
  | "share.visited"
  | "share.passcode_failed"
  | "invoice.issued"
  | "invoice.revised"
  | "invoice.paid"
  | "invoice.unpaid"
  | "invoice.voided"
  | "file.downloaded"
  | "file.ready"
  | "file.failed"
  | "owner.signed_in"
  | "test.ping";

type Db = Pick<typeof db, "insert" | "select">;

/**
 * Records the event and returns its id. Given a transaction (`conn`), the hook deliveries go in the
 * same transaction and are sent after the response, so after the commit. `dispatch: false` leaves
 * them for the sweep.
 */
/** Where a guest acted from: their browser session, if they have one, and the request's address and user agent. */
export type Origin = { sessionId?: string | null; ip?: string | null; ua?: string | null };

export async function logEvent(
  e: { orgId: string; projectId?: string | null; shareId?: string | null; actorLabel: string; type: EventType; payload?: Record<string, unknown>; origin?: Origin },
  conn: Db = db,
  opts: { dispatch?: boolean } = {},
): Promise<string> {
  const o = e.origin;
  const [row] = await conn
    .insert(schema.studioEvents)
    .values({ orgId: e.orgId, projectId: e.projectId ?? null, shareId: e.shareId ?? null, actorLabel: e.actorLabel, type: e.type, payload: e.payload ?? {}, sessionId: o?.sessionId ?? null, ip: o?.ip ?? null, ua: o?.ua?.slice(0, 300) ?? null })
    .returning({ id: schema.studioEvents.id });
  const keys = await queueDeliveries({ id: row!.id, orgId: e.orgId, type: e.type }, conn);
  if (opts.dispatch !== false) dispatchAfterResponse(keys);
  return row!.id;
}

/** Shown in the project's log, not in the short Activity lists: every load of a passcode page, mostly link previews. */
export const LOG_ONLY: readonly EventType[] = ["share.visited"];

export async function listEvents(orgId: string, scope: { projectId?: string; shareId?: string }, limit = 50) {
  const where = [eq(schema.studioEvents.orgId, orgId), notInArray(schema.studioEvents.type, [...LOG_ONLY])];
  if (scope.projectId) where.push(eq(schema.studioEvents.projectId, scope.projectId));
  if (scope.shareId) where.push(eq(schema.studioEvents.shareId, scope.shareId));
  return db.select().from(schema.studioEvents).where(and(...where)).orderBy(desc(schema.studioEvents.createdAt)).limit(limit);
}

/** One line for the feed: "Sam commented on #3 · Banner v2". */
export function describeEvent(e: { type: string; actorLabel: string; payload: Record<string, unknown> }): string {
  const p = e.payload;
  const where = typeof p.where === "string" && p.where ? ` on ${p.where}` : "";
  switch (e.type) {
    case "share.created":
      return `${e.actorLabel} created the review link${typeof p.title === "string" ? ` “${p.title}”` : ""}`;
    case "share.revoked":
      return `${e.actorLabel} ended the review link`;
    case "share.opened":
      return `${e.actorLabel} opened the review link`;
    case "share.visited":
      return "Someone loaded the passcode page";
    case "share.passcode_failed":
      return `Someone entered a wrong passcode${p.locked ? " and the link locked for them" : ""}`;
    case "version.uploaded":
      return `${e.actorLabel} uploaded${where}`;
    case "version.released":
      return `${e.actorLabel} released to the client: ${typeof p.where === "string" ? p.where : "versions"}`;
    case "comment.added":
      return `${e.actorLabel} commented${where}`;
    case "comment.replied":
      return `${e.actorLabel} replied${where}`;
    case "comment.resolved":
      return `${e.actorLabel} resolved a comment${where}`;
    case "comment.reopened":
      return `${e.actorLabel} reopened a comment${where}`;
    case "comment.hidden":
      return `${e.actorLabel} hid a comment${where}`;
    case "decision.approved":
      return `${e.actorLabel} approved${where}`;
    case "decision.changes_requested":
      return `${e.actorLabel} requested changes${where}`;
    case "invoice.issued":
      return `${e.actorLabel} issued invoice ${String(p.number)}`;
    case "invoice.revised":
      return `${e.actorLabel} edited invoice ${String(p.number)}`;
    case "invoice.paid":
      return `${e.actorLabel} marked invoice ${String(p.number)} paid`;
    case "invoice.unpaid":
      return `${e.actorLabel} marked invoice ${String(p.number)} unpaid`;
    case "invoice.voided":
      return `${e.actorLabel} voided invoice ${String(p.number)}`;
    case "file.downloaded":
      return `${e.actorLabel} downloaded ${typeof p.label === "string" && p.label ? `“${p.label}”` : typeof p.file === "string" ? p.file : "a file"}${where}`;
    case "reviewer.joined":
      return `${e.actorLabel} joined the review`;
    case "file.ready":
      return `${e.actorLabel} finished processing${where}`;
    case "file.failed":
      return `${e.actorLabel} couldn’t process${where}`;
    case "owner.signed_in":
      return `${e.actorLabel} signed in to the studio`;
    case "test.ping":
      return `${e.actorLabel} sent a test to the hook${typeof p.hook === "string" ? ` “${p.hook}”` : ""}`;
    default:
      return `${e.actorLabel}: ${e.type}`;
  }
}
