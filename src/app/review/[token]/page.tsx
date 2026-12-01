import { headers } from "next/headers";

import { Ended } from "@/components/review/Ended";
import { Gate } from "@/components/review/Gate";
import { Workspace } from "@/components/review/Workspace";
import { decrypt } from "@/lib/studio/crypto";
import { isDigitPasscode } from "@/lib/studio/passcode";
import type { ReviewApi } from "@/lib/studio/room-types";
import { clientIp, noteGateVisit, touchReviewer } from "@/services/studio/access";
import { getBrand } from "@/services/studio/brand";
import { guestScope, listThreads } from "@/services/studio/comments";
import { listDeliverables } from "@/services/studio/deliverables";
import { guestState } from "@/services/studio/guest";
import { getProject, projectRounds } from "@/services/studio/projects";
import { initialSelection, latestSignoffs, projectClientName, toView } from "@/services/studio/room-data";
import { shareHasDrafts } from "@/services/studio/release";
import { loadShareContent, shareInvoice } from "@/services/studio/room";
import { commentAction, decideAction, deleteAction, editAction, replyAction, resolveAction, threadsAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string; c?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const g = await guestState(token);

  if (g.kind === "missing") return <Ended token={token} studioName="" hasLogo={false} supportEmail={null} website={null} reason="missing" />;

  const brand = await getBrand(g.share.orgId);
  const hasLogo = false;
  if (g.kind === "ended") return <Ended token={token} studioName={brand.studioName} hasLogo={hasLogo} supportEmail={brand.supportEmail} website={brand.website} reason={g.reason} />;

  const clientName = await projectClientName(g.share.projectId);
  if (g.kind === "gate") {
    const h = await headers();
    await noteGateVisit(g.share, { ip: clientIp(h), ua: h.get("user-agent") });
    const code = decrypt(g.share.passcodeEnc);
    return <Gate token={token} studioName={brand.studioName} hasLogo={hasLogo} title={g.share.title} clientName={clientName} digits={isDigitPasscode(code)} length={code.length} />;
  }

  const { share, reviewer } = g;
  await touchReviewer(reviewer.id);
  const content = await loadShareContent(share);
  if (content.length === 0) {
    const reason = (await shareHasDrafts(share.id)) ? "waiting" : "revoked";
    return <Ended token={token} studioName={brand.studioName} hasLogo={hasLogo} supportEmail={brand.supportEmail} website={brand.website} reason={reason} />;
  }

  const versionIds = content.flatMap((a) => a.variations.flatMap((v) => v.versions.map((x) => x.id)));
  const [signoffs, project, deliverables, invoice] = await Promise.all([
    latestSignoffs(versionIds),
    getProject(share.orgId, share.projectId),
    listDeliverables(versionIds),
    share.downloadPolicy === "after_payment" ? shareInvoice(share) : null,
  ]);
  const unlock = share.downloadPolicy === "after_payment" ? { number: invoice?.number ?? null, paid: invoice?.status === "paid" } : null;
  const rounds = project ? await projectRounds(share.orgId, project) : null;
  const initial = initialSelection(content, sp.v);
  const scope = await guestScope(share, initial.versionId);
  const initialThreads = scope ? await listThreads(scope, { reviewerId: reviewer.id }) : [];

  const api: ReviewApi = {
    threads: threadsAction.bind(null, token),
    comment: commentAction.bind(null, token),
    reply: replyAction.bind(null, token),
    resolve: resolveAction.bind(null, token),
    edit: editAction.bind(null, token),
    remove: deleteAction.bind(null, token),
    decide: decideAction.bind(null, token),
  };

  return (
    <Workspace
      audience="client"
      token={token}
      assets={toView(share, content, signoffs, { deliverables, paid: !!unlock?.paid })}
      initial={{ ...initial, commentId: sp.c ?? null }}
      initialThreads={initialThreads}
      api={api}
      commentsOpen={share.commentsOpen}
      brand={{ studioName: brand.studioName, hasLogo }}
      title={share.title}
      viewerName={reviewer.name}
      clientName={clientName}
      rounds={rounds ? { label: rounds.label, over: rounds.over, note: rounds.note } : null}
      cover={{ key: share.id, message: share.message, notes: share.notes }}
      downloadPolicy={share.downloadPolicy}
      invoice={unlock}
    />
  );
}
