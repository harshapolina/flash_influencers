import { useEffect, useState } from "react";
import { adminApi, type UserDetail } from "../api";
import {
  Avatar, Empty, ErrorState, JsonBlock, Loading, Pager, Pill, downloadBlob, fmtDate, fmtDateTime, fmtInr, fmtNum, go, humanize,
  useAction, useAsync, useAuth, useReason,
} from "../ui";
import { ApplicationPanel } from "./Applications";
import { DocumentList } from "./Documents";

const ACCOUNT = ["restricted", "active", "suspended", "blocked", "deactivated", "deletion_pending"];
const APPLICATION = ["draft", "submitted", "pending_review", "under_review", "info_required", "waitlisted", "approved", "rejected", "withdrawn"];
const FILTER_KEYS = ["segment", "role", "accountStatus", "applicationStatus", "city", "q", "from", "to", "emailVerified", "sort", "page"] as const;

export function UsersPage({ query }: { query: URLSearchParams }) {
  const { can } = useAuth();
  const params = Object.fromEntries(FILTER_KEYS.map((k) => [k, query.get(k) || ""])) as Record<(typeof FILTER_KEYS)[number], string>;
  const page = Number(params.page) || 1;
  const { data, error, loading, reload } = useAsync(() => adminApi.users({ ...params, page, pageSize: 25 }), [query.toString()]);
  const [search, setSearch] = useState(params.q);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { run, busy } = useAction();
  const ask = useReason();

  useEffect(() => setSearch(params.q), [params.q]);
  useEffect(() => setSelected(new Set()), [query.toString()]);
  useEffect(() => {
    if (search === params.q) return;
    const t = window.setTimeout(() => update({ q: search }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function update(patch: Partial<Record<(typeof FILTER_KEYS)[number], string | number>>) {
    go("users", { ...params, page: 1, ...patch });
  }

  const exportCsv = () => run(async () => downloadBlob(await adminApi.exportUsers(params), `orbitly-users-${new Date().toISOString().slice(0, 10)}.csv`), "Export downloaded. It was recorded in the audit log.");

  const bulk = async (action: "suspend" | "restore") => {
    const reason = await ask({ title: `${action === "suspend" ? "Suspend" : "Restore"} ${selected.size} account(s)`, confirmLabel: action === "suspend" ? "Suspend" : "Restore", danger: action === "suspend" });
    if (!reason) return;
    const r = await run(() => adminApi.bulk({ ids: [...selected], action, reason }));
    if (r) {
      window.alert(`${r.succeeded} succeeded, ${r.failed} failed.${r.failed ? "\n\n" + r.results.filter((x) => !x.ok).map((x) => `${x.id}: ${x.error}`).join("\n") : ""}`);
      reload();
    }
  };

  const all = data?.users || [];
  const toggleAll = () => setSelected(selected.size === all.length ? new Set() : new Set(all.map((u) => u.id)));

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Users</h1>
          {params.segment && <p className="muted small">Segment: {humanize(params.segment)} <button className="btn link" onClick={() => update({ segment: "" })}>clear</button></p>}
        </div>
        <div className="row">
          {can("users.export") && <button className="btn" onClick={exportCsv} disabled={busy}>Export CSV</button>}
        </div>
      </div>
      <div className="filters" role="search">
        <input className="input search" placeholder="Search name, email, company, handle or ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
        <select className="input" value={params.role} onChange={(e) => update({ role: e.target.value })} aria-label="Role">
          <option value="">All roles</option><option value="brand">Brands</option><option value="creator">Creators</option>
        </select>
        <select className="input" value={params.applicationStatus} onChange={(e) => update({ applicationStatus: e.target.value })} aria-label="Application status">
          <option value="">Any application</option>{APPLICATION.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select className="input" value={params.accountStatus} onChange={(e) => update({ accountStatus: e.target.value })} aria-label="Account status">
          <option value="">Any account</option>{ACCOUNT.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select className="input" value={params.emailVerified} onChange={(e) => update({ emailVerified: e.target.value })} aria-label="Email verification">
          <option value="">Email: any</option><option value="true">Email verified</option><option value="false">Email not verified</option>
        </select>
        <input className="input" placeholder="City" defaultValue={params.city} onBlur={(e) => e.target.value !== params.city && update({ city: e.target.value })} aria-label="City" />
        <select className="input" value={params.sort || "-createdAt"} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort">
          <option value="-createdAt">Newest first</option><option value="createdAt">Oldest first</option><option value="name">Name A–Z</option><option value="-lastActiveAt">Recently active</option>
        </select>
      </div>
      {selected.size > 0 && (
        <div className="banner info spread">
          <span>{selected.size} selected</span>
          <div className="row">
            {can("users.suspend") && <button className="btn" disabled={busy} onClick={() => bulk("suspend")}>Suspend</button>}
            {can("users.restore") && <button className="btn" disabled={busy} onClick={() => bulk("restore")}>Restore</button>}
            <button className="btn link" onClick={() => setSelected(new Set())}>Clear selection</button>
          </div>
        </div>
      )}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          {!data.sensitive && <p className="small muted" style={{ marginBottom: 8 }}>Emails and phone numbers are masked for your role.</p>}
          <div className="tbl-wrap">
            {all.length === 0 ? <Empty title="No users match">Try clearing a filter or searching for something else.</Empty> : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th><input type="checkbox" aria-label="Select all on this page" checked={selected.size === all.length} onChange={toggleAll} /></th>
                    <th>User</th><th>Role</th><th>Application</th><th>Account</th><th>Onboarding</th><th>Verification</th><th>Documents</th><th>City</th><th>Reviewer</th><th>Registered</th><th>Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {all.map((u) => (
                    <tr key={u.id} className="clickable" onClick={() => go(`users/${u.id}`)}>
                      <td onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${u.displayName}`} checked={selected.has(u.id)} onChange={() => setSelected((s) => { const n = new Set(s); n.has(u.id) ? n.delete(u.id) : n.add(u.id); return n; })} />
                      </td>
                      <td>
                        <div className="row" style={{ flexWrap: "nowrap" }}>
                          <Avatar name={u.displayName} src={u.avatarUrl} />
                          <div><div style={{ fontWeight: 600 }}>{u.displayName}</div><div className="small muted">{u.email}</div></div>
                        </div>
                      </td>
                      <td>{humanize(u.role)}</td>
                      <td><Pill value={u.applicationStatus} /></td>
                      <td><Pill value={u.accountStatus} /></td>
                      <td className="num">{u.onboardingPercent}%</td>
                      <td className="small">{[u.emailVerified && "Email", u.phoneVerified && "Phone", u.identityVerified && "Identity", u.socialConnected && "Social"].filter(Boolean).join(" · ") || "—"}</td>
                      <td><Pill value={u.documentStatus === "none" ? null : u.documentStatus} /></td>
                      <td>{u.city || "—"}</td>
                      <td>{u.assignedReviewer?.name || "—"}</td>
                      <td>{fmtDate(u.createdAt)}</td>
                      <td>{fmtDateTime(u.lastActiveAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: p })} />
        </>
      )}
    </>
  );
}

/* ---------- detail ---------- */

type Tab = "overview" | "application" | "documents" | "profile" | "activity" | "notes";

export function UserDetailPage({ id, initialTab = "overview" }: { id: string; initialTab?: Tab }) {
  const { data, error, loading, reload } = useAsync(() => adminApi.user(id), [id]);
  const [tab, setTab] = useState<Tab>(initialTab);

  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={8} />;
  const u = data.user;
  const tabs: [Tab, string][] = [["overview", "Overview"], ["application", "Application & review"], ["documents", `Documents (${data.documents.filter((d) => !d.superseded).length})`], ["profile", u.role === "creator" ? "Creator profile" : "Business profile"], ["activity", "Audit trail"], ["notes", "Notes & support"]];

  return (
    <>
      <div className="adm-head">
        <div className="row" style={{ gap: 12 }}>
          <button className="btn" onClick={() => history.back()} aria-label="Back">←</button>
          <Avatar name={u.displayName} src={u.avatarUrl} />
          <div>
            <h1>{u.displayName}</h1>
            <div className="row small muted">{humanize(u.role)} · <Pill value={u.applicationStatus} /> <Pill value={u.accountStatus} /> {loading && "Refreshing…"}</div>
          </div>
        </div>
        <AccountActions detail={data} onChanged={reload} />
      </div>
      <div className="tabs" role="tablist">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === "overview" && <Overview d={data} onChanged={reload} />}
      {tab === "application" && <ApplicationPanel detail={data} onChanged={reload} />}
      {tab === "documents" && <DocumentList userId={u.id} documents={data.documents} onChanged={reload} />}
      {tab === "profile" && <RoleProfile d={data} />}
      {tab === "activity" && <Timeline d={data} />}
      {tab === "notes" && <Notes d={data} onChanged={reload} />}
    </>
  );
}

function AccountActions({ detail, onChanged }: { detail: UserDetail; onChanged: () => void }) {
  const { can } = useAuth();
  const ask = useReason();
  const { run, busy } = useAction();
  const status = detail.user.accountStatus;
  const act = async (action: "suspend" | "block" | "restore") => {
    const reason = await ask({
      title: `${humanize(action)} ${detail.user.displayName}`,
      body: action === "block"
        ? <p>Blocking signs the user out everywhere, disconnects live chat and closes pending bookings. It requires your authenticator code.</p>
        : action === "suspend"
          ? <p>Suspended users can finish active bookings and contact support, but can't be discovered or take new work.</p>
          : <p>Restores the account to its previous working state.</p>,
      confirmLabel: humanize(action),
      danger: action !== "restore",
    });
    if (!reason) return;
    if (await run(() => adminApi.accountAction(detail.user.id, action, reason), "Account updated.")) onChanged();
  };
  return (
    <div className="row">
      {can("users.suspend") && !["suspended", "blocked", "deleted"].includes(status) && <button className="btn" disabled={busy} onClick={() => act("suspend")}>Suspend</button>}
      {can("users.block") && !["blocked", "deleted"].includes(status) && <button className="btn danger" disabled={busy} onClick={() => act("block")}>Block</button>}
      {can("users.restore") && ["suspended", "blocked", "deactivated"].includes(status) && <button className="btn primary" disabled={busy} onClick={() => act("restore")}>Restore</button>}
    </div>
  );
}

function Overview({ d, onChanged }: { d: UserDetail; onChanged: () => void }) {
  const { can } = useAuth();
  const ask = useReason();
  const { run, busy } = useAction();
  const u = d.user;
  const edit = async () => {
    const name = window.prompt("Name", u.name);
    if (name === null) return;
    const city = window.prompt("City", u.city);
    if (city === null) return;
    const reason = await ask({ title: "Reason for editing this profile", confirmLabel: "Save changes" });
    if (!reason) return;
    const body: { name?: string; city?: string; reason: string } = { reason };
    if (name.trim() && name.trim() !== u.name) body.name = name.trim();
    if (city.trim() && city.trim() !== u.city) body.city = city.trim();
    if (await run(() => adminApi.updateUser(u.id, body), "Profile updated.")) onChanged();
  };
  return (
    <div className="grid2">
      <section className="card">
        <div className="spread"><h2>Account</h2>{can("users.update") && <button className="btn" onClick={edit} disabled={busy}>Edit</button>}</div>
        <dl className="dl" style={{ marginTop: 12 }}>
          <dt>User ID</dt><dd className="mono">{u.id}</dd>
          <dt>Email</dt><dd>{u.email} {u.emailVerified ? <span className="pill ok">verified</span> : <span className="pill warn">not verified</span>}</dd>
          <dt>Phone</dt><dd>{u.phone || "—"} {u.phone && (u.phoneVerified ? <span className="pill ok">verified</span> : <span className="pill warn">not verified</span>)}</dd>
          <dt>Sign-in method</dt><dd>{humanize(u.authProvider)}</dd>
          <dt>City</dt><dd>{u.city || "—"}</dd>
          <dt>Registered</dt><dd>{fmtDateTime(u.createdAt)}</dd>
          <dt>Last active</dt><dd>{fmtDateTime(u.lastActiveAt)}</dd>
          <dt>Identity verified</dt><dd>{u.identityVerified ? "Yes" : "No"}</dd>
          <dt>Requirements met</dt><dd>{u.requirementsMet ? "Yes" : "No"}</dd>
        </dl>
        {!d.sensitive && <p className="small muted" style={{ marginTop: 10 }}>Contact details are masked for your role.</p>}
      </section>
      <section className="card">
        <h2>Onboarding ({u.onboarding.percent}%)</h2>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {u.onboarding.items.map((i) => <li key={i.key}>{i.done ? "✓" : "○"} {humanize(i.key)}</li>)}
        </ul>
        <h3 style={{ marginTop: 14 }}>What this account can do right now</h3>
        <p className="small">{u.capabilities.length ? u.capabilities.map(humanize).join(", ") : "Nothing beyond completing their application."}</p>
        {d.waitlist.length > 0 && (
          <>
            <h3 style={{ marginTop: 14 }}>Waitlist</h3>
            {d.waitlist.map((w) => <div key={w.id} className="small"><Pill value={w.status} /> {humanize(w.reason)} · since {fmtDate(w.enteredAt)} · priority {w.priority}</div>)}
          </>
        )}
        {d.privacyRequests.length > 0 && (
          <>
            <h3 style={{ marginTop: 14 }}>Privacy requests</h3>
            {d.privacyRequests.map((p) => <div key={p.id} className="small"><Pill value={p.status} /> {humanize(p.type)} · {fmtDate(p.createdAt)}</div>)}
          </>
        )}
        <h3 style={{ marginTop: 14 }}>Active days (last 30)</h3>
        <p className="small">{d.activityDays.length ? `${d.activityDays.length} day(s), most recent ${d.activityDays[0]}` : "No recorded activity."}</p>
      </section>
    </div>
  );
}

function RoleProfile({ d }: { d: UserDetail }) {
  if (d.user.role === "creator") {
    return (
      <div className="stack">
        <section className="card">
          <h2>Social accounts</h2>
          {!d.social?.length ? <p className="muted">No social account connected.</p> : (
            <table className="tbl">
              <thead><tr><th>Platform</th><th>Handle</th><th>Followers</th><th>Following</th><th>Posts</th><th>Views</th><th>View rate</th><th>Source</th><th>Synced</th></tr></thead>
              <tbody>
                {d.social.map((s) => (
                  <tr key={s.platform}>
                    <td>{humanize(s.platform)}</td>
                    <td>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.handle || s.url}</a> : s.handle || "—"}</td>
                    <td className="num">{fmtNum(s.followers)}</td><td className="num">{fmtNum(s.following)}</td><td className="num">{fmtNum(s.posts)}</td><td className="num">{fmtNum(s.views)}</td>
                    <td className="num">{s.viewRate === null ? "—" : `${s.viewRate}%`}</td>
                    <td>{humanize(s.source)}</td>
                    <td><Pill value={s.freshness} /> <span className="small muted">{fmtDateTime(s.syncedAt)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {d.audienceInsightsNote && <p className="small muted" style={{ marginTop: 8 }}>{d.audienceInsightsNote}</p>}
        </section>
        <div className="grid2">
          <section className="card"><h2>Creator profile</h2>{d.languages && <p>Languages: {d.languages}</p>}<JsonBlock value={d.creatorProfile} /></section>
          <section className="card">
            <h2>Bookings</h2>
            {!d.bookings?.length ? <p className="muted">No bookings.</p> : (
              <table className="tbl"><thead><tr><th>Booking</th><th>Status</th><th>Price</th><th>Date</th></tr></thead>
                <tbody>{d.bookings.map((b) => <tr key={String(b.id)}><td className="mono">{String(b.id)}</td><td><Pill value={String(b.status)} /></td><td>{fmtInr(Number(b.price) || 0)}</td><td>{fmtDate(String(b.createdAt || ""))}</td></tr>)}</tbody>
              </table>
            )}
            {d.ledger === null ? <p className="small muted">Earnings are hidden for your role.</p> : d.ledger && d.ledger.length > 0 && (
              <>
                <h3 style={{ marginTop: 12 }}>Ledger</h3>
                <table className="tbl"><tbody>{d.ledger.map((t) => <tr key={String(t.id)}><td>{String(t.desc)}</td><td className="num">{String(t.amount)}</td><td><Pill value={String(t.status).toLowerCase()} /></td><td>{fmtDate(String(t.createdAt || ""))}</td></tr>)}</tbody></table>
              </>
            )}
          </section>
        </div>
      </div>
    );
  }
  return (
    <div className="grid2">
      <section className="card"><h2>Business</h2><JsonBlock value={d.business} /><p className="small muted" style={{ marginTop: 8 }}>{d.teamMembersNote}</p></section>
      <section className="card">
        <h2>Campaigns & collaborations</h2>
        <p>{fmtNum(d.completedCollaborations)} completed collaborations · {fmtInr(d.bookedValueCompleted)} completed booking value</p>
        {!d.campaigns?.length ? <p className="muted">No campaigns.</p> : (
          <table className="tbl"><thead><tr><th>Title</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>{d.campaigns.map((c) => <tr key={String(c.id)}><td className="wrap">{String(c.title)}</td><td><Pill value={String(c.status)} /></td><td>{fmtDate(String(c.createdAt || ""))}</td></tr>)}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Timeline({ d }: { d: UserDetail }) {
  if (d.timeline === null) return <Empty title="Audit trail hidden">Needs the audit.read permission.</Empty>;
  if (!d.timeline.length) return <Empty title="No recorded events yet" />;
  return (
    <ul className="timeline card">
      {d.timeline.map((e) => (
        <li key={e.id}>
          <div><strong>{humanize(e.action)}</strong> {e.result !== "success" && <Pill value={e.result} />}</div>
          <div className="small muted">{fmtDateTime(e.at)} · {e.actorType}{e.actorId ? ` ${e.actorId}` : ""}</div>
          {e.reason && <div className="small">Reason: {e.reason}</div>}
        </li>
      ))}
    </ul>
  );
}

function Notes({ d, onChanged }: { d: UserDetail; onChanged: () => void }) {
  const [text, setText] = useState("");
  const { run, busy } = useAction();
  return (
    <div className="grid2">
      <section className="card">
        <h2>Internal notes</h2>
        <p className="small muted">Only administrators see these.</p>
        {d.notes === null ? <p className="muted">Hidden for your role.</p> : (
          <>
            <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (await run(() => adminApi.addNote(d.user.id, text), "Note added.")) { setText(""); onChanged(); } }}>
              <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note for other admins" maxLength={2000} />
              <div><button className="btn primary" disabled={busy || text.trim().length < 2}>Add note</button></div>
            </form>
            <ul className="timeline" style={{ marginTop: 12 }}>
              {d.notes.map((n) => <li key={n.id}><div style={{ whiteSpace: "pre-wrap" }}>{n.text}</div><div className="small muted">{n.adminName} · {fmtDateTime(n.createdAt)}</div></li>)}
            </ul>
          </>
        )}
      </section>
      <section className="card">
        <h2>Support tickets</h2>
        {d.supportTickets === null ? <p className="muted">Hidden for your role.</p> : !d.supportTickets.length ? <p className="muted">No tickets.</p> : (
          d.supportTickets.map((t) => <div key={t.id} className="spread small" style={{ padding: "4px 0" }}><span>{t.subject}</span><span><Pill value={t.status} /> {fmtDate(t.createdAt)}</span></div>)
        )}
      </section>
    </div>
  );
}
