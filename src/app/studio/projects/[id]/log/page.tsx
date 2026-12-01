import Link from "next/link";
import { notFound } from "next/navigation";

import { cardCls, Page, Title } from "@/components/studio/kit";
import { LocalTime } from "@/components/studio/LocalTime";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { studioMember } from "@/lib/studio/member";
import { describeAgent } from "@/lib/studio/user-agent";
import { describeEvent } from "@/services/studio/events";
import { type LogShow, projectLog, projectSessions } from "@/services/studio/log";
import { projectOverview } from "@/services/studio/projects";
import { listShares } from "@/services/studio/shares";

export const dynamic = "force-dynamic";

const SHOW: { key: LogShow; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "client", label: "Client only" },
  { key: "access", label: "Visits and sign-ins" },
];

/** Events a guest's browser did, or tried: these get the amber mark. */
const WATCH = new Set(["share.passcode_failed"]);

const tag = (sessionId: string) => sessionId.replace(/-/g, "").slice(0, 4).toUpperCase();

function From({ ip, ua, sessionId }: { ip: string | null; ua: string | null; sessionId: string | null }) {
  if (!ip && !ua && !sessionId) return <span className="text-fg-muted">—</span>;
  const agent = describeAgent(ua);
  return (
    <span className="flex flex-col gap-0.5">
      <span className={agent.bot ? "text-fg-muted" : ""} title={ua ?? undefined}>
        {agent.label}
        {sessionId && <span className="num ml-1.5 text-[11.5px] text-fg-muted">· browser {tag(sessionId)}</span>}
      </span>
      {ip && (
        <a href={`https://ipinfo.io/${encodeURIComponent(ip)}`} target="_blank" rel="noreferrer noopener" className="num w-fit text-[12px] text-fg-muted underline decoration-rule underline-offset-2 hover:text-fg" title="Look up this address: provider, place, VPN or Tor">
          {ip}
        </a>
      )}
    </span>
  );
}

export default async function ProjectLogPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ link?: string; show?: string; before?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const member = await studioMember();
  if (member.role !== "owner") {
    return (
      <main className="flex flex-1 items-center justify-center px-4">
        <p className="text-[14px] text-fg-muted">The project log is for the workspace owner.</p>
      </main>
    );
  }
  const overview = await projectOverview(member.orgId, id);
  if (!overview) notFound();
  const { project, client } = overview;

  const shares = await listShares(member.orgId, id);
  const shareId = shares.some((s) => s.id === sp.link) ? sp.link : undefined;
  const show: LogShow = SHOW.some((s) => s.key === sp.show) ? (sp.show as LogShow) : "all";
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? new Date(sp.before) : undefined;
  const [{ entries, more }, sessions] = await Promise.all([projectLog(member.orgId, id, { shareId, show, before }), projectSessions(member.orgId, id, shareId)]);

  const href = (p: { link?: string | null; show?: LogShow; before?: string | null }) => {
    const q = new URLSearchParams();
    const link = p.link === undefined ? shareId : p.link;
    const s = p.show ?? show;
    if (link) q.set("link", link);
    if (s !== "all") q.set("show", s);
    if (p.before) q.set("before", p.before);
    const qs = q.toString();
    return `/studio/projects/${id}/log${qs ? `?${qs}` : ""}`;
  };
  const pill = (on: boolean) => `rounded-full border px-3 py-1 text-[12.5px] ${on ? "border-line-strong bg-hover text-fg" : "border-rule text-fg-3 hover:text-fg"}`;

  return (
    <>
      <StudioHeader trail={[{ label: client.name, href: `/studio/clients/${client.id}` }, { label: project.name, href: `/studio/projects/${id}` }, { label: "Log" }]} />
      <Page wide>
        <Title sub="Everything that happened on this project, with where each client action came from. Times are in your timezone. Only you see addresses; hooks never send them.">Log</Title>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 text-[12.5px] text-fg-muted">Review link</span>
            <Link href={href({ link: null })} className={pill(!shareId)}>
              All links
            </Link>
            {shares.map((s) => (
              <Link key={s.id} href={href({ link: s.id })} className={pill(shareId === s.id)}>
                {s.title}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 text-[12.5px] text-fg-muted">Show</span>
            {SHOW.map((s) => (
              <Link key={s.key} href={href({ show: s.key })} className={pill(show === s.key)}>
                {s.label}
              </Link>
            ))}
          </div>
        </div>

        <section aria-labelledby="events" className="flex flex-col gap-3">
          <h2 id="events" className="text-[17px] font-semibold">
            Events
          </h2>
          {entries.length === 0 ? (
            <p className="text-[13.5px] text-fg-muted">{before ? "Nothing older." : "Nothing here yet."}</p>
          ) : (
            <div className={`${cardCls} overflow-x-auto`}>
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead className="border-b border-rule text-[12px] text-fg-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-normal">When</th>
                    <th className="px-4 py-2.5 font-normal">What</th>
                    <th className="px-4 py-2.5 font-normal">Review link</th>
                    <th className="px-4 py-2.5 font-normal">From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {entries.map((e) => (
                    <tr key={e.id} className="align-top" data-testid="log-row">
                      <td className="px-4 py-2.5 whitespace-nowrap text-fg-2">
                        <LocalTime iso={e.createdAt.toISOString()} className="num text-[12.5px]" />
                      </td>
                      <td className="px-4 py-2.5">
                        {WATCH.has(e.type) && (
                          <span aria-hidden className="mr-1.5 text-attention">
                            ▲
                          </span>
                        )}
                        {describeEvent(e)}
                        {typeof e.payload.excerpt === "string" && e.payload.excerpt && <span className="mt-0.5 block text-[12.5px] text-fg-muted">“{e.payload.excerpt}”</span>}
                      </td>
                      <td className="px-4 py-2.5 text-fg-2">{e.share ? <Link href={href({ link: e.share.id })} className="hover:text-fg">{e.share.title}</Link> : <span className="text-fg-muted">—</span>}</td>
                      <td className="px-4 py-2.5 text-[12.5px]">
                        <From ip={e.ip} ua={e.ua} sessionId={e.sessionId} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {more && (
            <Link href={href({ before: entries[entries.length - 1]!.createdAt.toISOString() })} className="w-fit text-[13px] text-fg-3 hover:text-fg">
              Older →
            </Link>
          )}
          {before && (
            <Link href={href({})} className="w-fit text-[13px] text-fg-3 hover:text-fg">
              ← Back to the newest
            </Link>
          )}
        </section>

        <section aria-labelledby="browsers" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="browsers" className="text-[17px] font-semibold">
              Browsers that entered a passcode
            </h2>
            <p className="text-[13px] text-fg-muted">Each right passcode starts one browser session, which lasts 30 days. Everything that browser does afterwards carries its letter in the log above.</p>
          </div>
          {sessions.length === 0 ? (
            <p className="text-[13.5px] text-fg-muted">Nobody has entered a passcode{shareId ? " for this link" : ""} yet.</p>
          ) : (
            <div className={`${cardCls} overflow-x-auto`}>
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead className="border-b border-rule text-[12px] text-fg-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-normal">Entered</th>
                    <th className="px-4 py-2.5 font-normal">Browser</th>
                    <th className="px-4 py-2.5 font-normal">Review link</th>
                    <th className="px-4 py-2.5 font-normal">From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {sessions.map((s) => (
                    <tr key={s.id} className="align-top" data-testid="session-row">
                      <td className="px-4 py-2.5 whitespace-nowrap text-fg-2">
                        <LocalTime iso={s.createdAt.toISOString()} className="num text-[12.5px]" />
                        {s.expiresAt < new Date() && <span className="block text-[12px] text-fg-muted">Ended</span>}
                      </td>
                      <td className="num px-4 py-2.5">{tag(s.id)}</td>
                      <td className="px-4 py-2.5 text-fg-2">{s.share.title}</td>
                      <td className="px-4 py-2.5 text-[12.5px]">
                        <From ip={s.ip} ua={s.ua} sessionId={null} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </Page>
    </>
  );
}
