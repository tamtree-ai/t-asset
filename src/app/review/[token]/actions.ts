"use server";

import { cookies, headers } from "next/headers";

import { type ActionResult, guard, StudioError } from "@/lib/studio/errors";
import { clientIp, findShareByToken, limitOrThrow, sessionCookieName, SESSION_DAYS, touchReviewer, unlockShare } from "@/services/studio/access";
import { addReply, addRoot, type Author, type CommentView, deleteOwn, editComment, guestScope, listThreads, setResolved } from "@/services/studio/comments";
import { decide, type DecideInput } from "@/services/studio/decisions";
import { requireReviewer } from "@/services/studio/guest";

async function meta() {
  const h = await headers();
  return { ip: clientIp(h), ua: h.get("user-agent") };
}

export async function unlockAction(token: string, passcode: string): Promise<ActionResult> {
  return guard(async () => {
    const m = await meta();
    const { sessionToken, shareId, expiresAt } = await unlockShare(token, passcode, m);
    const jar = await cookies();
    jar.set(sessionCookieName(shareId), sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: `/review/${token}`,
      maxAge: SESSION_DAYS * 86_400,
      expires: expiresAt,
    });
    return undefined;
  });
}

async function scopeFor(token: string, versionId: string) {
  const ctx = await requireReviewer(token);
  const scope = await guestScope(ctx.share, versionId);
  if (!scope) throw new StudioError("That version isn't part of this review.");
  const origin = { sessionId: ctx.session.id, ...(await meta()) };
  const author: Author = { kind: "reviewer", reviewerId: ctx.reviewer.id, label: ctx.reviewer.name, origin };
  return { ...ctx, scope, origin, author };
}

async function threadsFor(ctx: Awaited<ReturnType<typeof scopeFor>>): Promise<CommentView[]> {
  return listThreads(ctx.scope, { reviewerId: ctx.reviewer.id });
}

export async function threadsAction(token: string, versionId: string): Promise<ActionResult<CommentView[]>> {
  return guard(async () => {
    const ctx = await scopeFor(token, versionId);
    await touchReviewer(ctx.reviewer.id);
    return threadsFor(ctx);
  });
}

export async function commentAction(token: string, versionId: string, input: { body: string; annotation?: unknown }): Promise<ActionResult<CommentView[]>> {
  return guard(async () => {
    const ctx = await scopeFor(token, versionId);
    await limitOrThrow("comment", ctx.reviewer.id, "commenting");
    await addRoot(ctx.scope, ctx.author, { body: input.body, annotation: input.annotation });
    return threadsFor(ctx);
  });
}

export async function replyAction(token: string, versionId: string, input: { parentId: string; quoteId?: string | null; body: string }): Promise<ActionResult<CommentView[]>> {
  return guard(async () => {
    const ctx = await scopeFor(token, versionId);
    await limitOrThrow("comment", ctx.reviewer.id, "commenting");
    await addReply(ctx.scope, ctx.author, input);
    return threadsFor(ctx);
  });
}

export async function resolveAction(token: string, versionId: string, commentId: string, resolved: boolean): Promise<ActionResult<CommentView[]>> {
  return guard(async () => {
    const ctx = await scopeFor(token, versionId);
    await setResolved(ctx.scope, commentId, ctx.reviewer.name, resolved, ctx.origin);
    return threadsFor(ctx);
  });
}

export async function editAction(token: string, versionId: string, commentId: string, body: string): Promise<ActionResult<CommentView[]>> {
  return guard(async () => {
    const ctx = await scopeFor(token, versionId);
    await editComment(ctx.scope, ctx.author, commentId, body);
    return threadsFor(ctx);
  });
}

export async function deleteAction(token: string, versionId: string, commentId: string): Promise<ActionResult<CommentView[]>> {
  return guard(async () => {
    const ctx = await scopeFor(token, versionId);
    await deleteOwn(ctx.scope, ctx.author, commentId);
    return threadsFor(ctx);
  });
}

export async function decideAction(token: string, input: DecideInput): Promise<ActionResult<{ status: "approved" | "changes_requested" }>> {
  return guard(async () => {
    const ctx = await requireReviewer(token);
    const m = await meta();
    const { status } = await decide(ctx.share, ctx.reviewer, input, { ...m, sessionId: ctx.session.id });
    return { status: status as "approved" | "changes_requested" };
  });
}

/** Is the token still a live share? Lets the room show "this link has ended" without a reload when it is revoked mid-session. */
export async function pingAction(token: string): Promise<{ live: boolean }> {
  const share = await findShareByToken(token);
  return { live: !!share && !share.revokedAt && (!share.expiresAt || share.expiresAt > new Date()) };
}
