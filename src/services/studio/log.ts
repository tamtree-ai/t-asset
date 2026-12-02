/**
 * The project log: every event on a project with where a guest acted from, and every browser that
 * entered a review link's passcode. For the owner only; addresses never go out in hooks.
 */
import "server-only";

import { and, desc, eq, inArray, isNotNull, lt, or, type SQL } from "drizzle-orm";

import { db, schema } from "@/db";

export type LogShow = "all" | "client" | "access";

/** Getting in, and taking files out. */
export const ACCESS_TYPES = ["share.visited", "share.passcode_failed", "share.opened", "reviewer.joined", "file.downloaded"] as const;
const CLIENT_TYPES = [...ACCESS_TYPES, "decision.approved", "decision.changes_requested"];

export const LOG_PAGE = 100;

export type LogEntry = {
  id: string;
  type: string;
  actorLabel: string;
  payload: Record<string, unknown>;
  createdAt: Date;
  share: { id: string; title: string } | null;
  sessionId: string | null;
  ip: string | null;
  ua: string | null;
};

export async function projectLog(orgId: string, projectId: string, opts: { shareId?: string; show?: LogShow; before?: Date } = {}): Promise<{ entries: LogEntry[]; more: boolean }> {
  const e = schema.studioEvents;
  const where: (SQL | undefined)[] = [eq(e.orgId, orgId), eq(e.projectId, projectId)];
  if (opts.shareId) where.push(eq(e.shareId, opts.shareId));
  if (opts.before) where.push(lt(e.createdAt, opts.before));
  if (opts.show === "access") where.push(inArray(e.type, [...ACCESS_TYPES]));
  if (opts.show === "client") where.push(or(isNotNull(e.sessionId), isNotNull(e.ip), inArray(e.type, CLIENT_TYPES)));

  const rows = await db
    .select({
      id: e.id,
      type: e.type,
      actorLabel: e.actorLabel,
      payload: e.payload,
      createdAt: e.createdAt,
      shareId: e.shareId,
      shareTitle: schema.studioShares.title,
      sessionId: e.sessionId,
      ip: e.ip,
      ua: e.ua,
      sessionIp: schema.studioShareSessions.ip,
      sessionUa: schema.studioShareSessions.ua,
    })
    .from(e)
    .leftJoin(schema.studioShares, eq(schema.studioShares.id, e.shareId))
    .leftJoin(schema.studioShareSessions, eq(schema.studioShareSessions.id, e.sessionId))
    .where(and(...where))
    .orderBy(desc(e.createdAt), desc(e.id))
    .limit(LOG_PAGE + 1);

  const entries = rows.slice(0, LOG_PAGE).map((r) => ({
    id: r.id,
    type: r.type,
    actorLabel: r.actorLabel,
    payload: r.payload,
    createdAt: r.createdAt,
    share: r.shareId && r.shareTitle != null ? { id: r.shareId, title: r.shareTitle } : null,
    sessionId: r.sessionId,
    // Before an event kept its own address, its session's (from the passcode entry) stands in.
    ip: r.ip ?? r.sessionIp,
    ua: r.ua ?? r.sessionUa,
  }));
  return { entries, more: rows.length > LOG_PAGE };
}

export type BrowserSession = { id: string; share: { id: string; title: string }; ip: string | null; ua: string | null; createdAt: Date; expiresAt: Date; reviewer: string | null };

/** Each passcode entry is one browser session; newest first. */
export async function projectSessions(orgId: string, projectId: string, shareId?: string): Promise<BrowserSession[]> {
  const s = schema.studioShareSessions;
  const where = [eq(schema.studioShares.orgId, orgId), eq(schema.studioShares.projectId, projectId)];
  if (shareId) where.push(eq(s.shareId, shareId));
  const rows = await db
    .select({ id: s.id, shareId: s.shareId, shareTitle: schema.studioShares.title, ip: s.ip, ua: s.ua, createdAt: s.createdAt, expiresAt: s.expiresAt, reviewer: schema.studioReviewers.name })
    .from(s)
    .innerJoin(schema.studioShares, eq(schema.studioShares.id, s.shareId))
    .leftJoin(schema.studioReviewers, eq(schema.studioReviewers.id, s.reviewerId))
    .where(and(...where))
    .orderBy(desc(s.createdAt))
    .limit(200);
  return rows.map((r) => ({ id: r.id, share: { id: r.shareId, title: r.shareTitle }, ip: r.ip, ua: r.ua, createdAt: r.createdAt, expiresAt: r.expiresAt, reviewer: r.reviewer }));
}
