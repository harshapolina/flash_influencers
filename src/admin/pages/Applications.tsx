import { useState, type FormEvent } from "react";
import { adminApi, type UserDetail } from "../api";
import { Dialog, Empty, ErrorState, Loading, Pager, Pill, fmtDateTime, go, humanize, useAction, useAsync, useAuth, useReason } from "../ui";
import { UserDetailPage } from "./Users";

const STATUSES = ["pending_review", "under_review", "info_required", "submitted", "waitlisted", "approved", "rejected", "withdrawn", "draft"];
const WAITLIST_REASONS: Record<string, string> = {
  capacity: "Platform capacity reached",
  city_not_launched: "City not launched yet",
  supply_exceeds_demand: "Creator supply exceeds demand",
  brand_onboarding_paused: "Brand onboarding temporarily restricted",
  manual_review: "Additional manual review required",
  phased_onboarding: "Phased onboarding",
  other: "Other (documented)",
};

export function ApplicationsPage({ query }: { query: URLSearchParams }) {
  const { scope } = useAuth();
  const p = {
    status: query.get("status") ?? "pending_review",
    role: query.get("role") || "",
    assigned: query.get("assigned") || (scope === "assigned" ? "me" : "any"),
    escalated: query.get("escalated") || "",
    city: query.get("city") || "",
    page: Number(query.get("page")) || 1,
  };
  const { data, error, loading, reload } = useAsync(() => adminApi.applications({ ...p, pageSize: 25 }), [query.toString()]);
  const set = (patch: Partial<typeof p>) => go("applications", { ...p, page: 1, ...patch });

  return (
    <>
      <div className="adm-head"><h1>Applications</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      {scope === "assigned" && <p className="small muted" style={{ marginBottom: 8 }}>Your role only shows applications assigned to you or unassigned ones you can claim.</p>}
      <div className="filters">
        <select className="input" value={p.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          <option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select className="input" value={p.role} onChange={(e) => set({ role: e.target.value })} aria-label="Role"><option value="">All roles</option><option value="brand">Brands</option><option value="creator">Creators</option></select>
        <select className="input" value={p.assigned} onChange={(e) => set({ assigned: e.target.value })} aria-label="Assignment"><option value="any">Anyone</option><option value="me">Assigned to me</option><option value="unassigned">Unassigned</option></select>
        <select className="input" value={p.escalated} onChange={(e) => set({ escalated: e.target.value })} aria-label="Escalation"><option value="">Escalated or not</option><option value="true">Escalated only</option></select>
        <input className="input" placeholder="City" defaultValue={p.city} onBlur={(e) => e.target.value !== p.city && set({ city: e.target.value })} aria-label="City" />
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          <div className="tbl-wrap">
            {data.applications.length === 0 ? <Empty title="Queue is clear">No applications match these filters.</Empty> : (
              <table className="tbl">
                <thead><tr><th>Applicant</th><th>Role</th><th>Status</th><th>Requirements</th><th>City</th><th>Category</th><th>Reviewer</th><th>Submitted</th></tr></thead>
                <tbody>
                  {data.applications.map((a) => (
                    <tr key={a.id} className="clickable" onClick={() => go(`applications/${a.id}`)}>
                      <td><div style={{ fontWeight: 600 }}>{a.user?.name || a.userId}</div><div className="small muted">{a.user?.email}</div></td>
                      <td>{humanize(a.role)}</td>
                      <td><Pill value={a.status} /> {a.escalated && <span className="pill warn">escalated</span>}</td>
                      <td>{a.user?.requirementsMet ? <span className="pill ok">met</span> : <span className="pill warn">missing</span>}</td>
                      <td>{a.cityKey || "—"}</td>
                      <td>{a.category || "—"}</td>
                      <td>{a.assignedReviewer?.name || <span className="muted">unassigned</span>}</td>
                      <td>{fmtDateTime(a.submittedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => go("applications", { ...p, page })} />
        </>
      )}
    </>
  );
}

export function ApplicationDetailPage({ id }: { id: string }) {
  const { data, error, reload } = useAsync(() => adminApi.application(id), [id]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={6} />;
  return <UserDetailPage id={data.application.userId} initialTab="application" />;
}

type Decision = "approve" | "reject" | "request-info" | "waitlist" | "escalate" | "reopen";

export function ApplicationPanel({ detail, onChanged }: { detail: UserDetail; onChanged: () => void }) {
  const { can, admin } = useAuth();
  const app = detail.application;
  const { run, busy } = useAction();
  const [decision, setDecision] = useState<Decision | null>(null);
  const reviewers = useAsync(() => (can("applications.assign") ? adminApi.reviewers() : Promise.resolve({ reviewers: [] })), []);
  const unmet = detail.requirements.filter((r) => r.mandatory && !r.satisfied);
  const open = ["submitted", "pending_review", "under_review", "info_required"].includes(app.status);
  const mine = app.assignedReviewerId === admin.id;

  const simple = async (action: string, body: Record<string, unknown>, success: string) => {
    if (await run(() => adminApi.appAction(app.id, action, { expectedVersion: app.version, ...body }), success)) onChanged();
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="spread">
          <div>
            <h2>Application · cycle {app.cycle}</h2>
            <div className="row small muted" style={{ marginTop: 4 }}>
              <Pill value={app.status} /> {app.escalated && <span className="pill warn">escalated{app.escalationReason ? `: ${app.escalationReason}` : ""}</span>}
              <span>Submitted {fmtDateTime(app.submittedAt)}</span>
              <span>Reviewer: {app.assignedReviewerName || "unassigned"}</span>
              <span className="mono">v{app.version}</span>
            </div>
          </div>
          <div className="row">
            {open && !mine && can("applications.review") && <button className="btn" disabled={busy} onClick={() => simple("claim", {}, "Assigned to you.")}>Claim</button>}
            {can("applications.assign") && (
              <select
                className="input"
                style={{ width: "auto" }}
                aria-label="Assign reviewer"
                value={app.assignedReviewerId || ""}
                disabled={busy}
                onChange={(e) => simple("assign", { reviewerId: e.target.value || null }, "Reviewer updated.")}
              >
                <option value="">Unassigned</option>
                {reviewers.data?.reviewers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            )}
          </div>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          {app.status === "pending_review" && can("applications.review") && <button className="btn" disabled={busy} onClick={() => simple("start-review", {}, "Review started.")}>Start review</button>}
          {["under_review", "waitlisted"].includes(app.status) && can("applications.approve") && <button className="btn primary" disabled={busy} onClick={() => setDecision("approve")}>Approve…</button>}
          {open && can("applications.review") && <button className="btn" disabled={busy} onClick={() => setDecision("request-info")}>Request information…</button>}
          {open && can("waitlist.manage") && <button className="btn" disabled={busy} onClick={() => setDecision("waitlist")}>Waitlist…</button>}
          {open && can("applications.reject") && <button className="btn danger" disabled={busy} onClick={() => setDecision("reject")}>Reject…</button>}
          {open && !app.escalated && can("applications.review") && <button className="btn" disabled={busy} onClick={() => setDecision("escalate")}>Escalate…</button>}
          {["rejected", "withdrawn", "approved"].includes(app.status) && can("applications.review") && <button className="btn" disabled={busy} onClick={() => setDecision("reopen")}>Reopen…</button>}
        </div>
        {app.userFacingReason && <p className="small" style={{ marginTop: 10 }}>Shown to user: “{app.userFacingReason}”</p>}
      </section>

      <section className="card">
        <h2>Requirements</h2>
        {unmet.length > 0 && <div className="banner warn">{unmet.length} mandatory requirement(s) not met. Approval needs them satisfied or overridden.</div>}
        <table className="tbl">
          <thead><tr><th>Requirement</th><th>Mandatory</th><th>State</th><th>Detail</th></tr></thead>
          <tbody>
            {detail.requirements.map((r) => (
              <tr key={r.key}>
                <td>{r.label} {r.highRisk && <span className="pill bad">high risk</span>}</td>
                <td>{r.mandatory ? "Yes" : "Optional"}</td>
                <td><Pill value={r.state || (r.satisfied ? "approved" : "pending")} /></td>
                <td className="wrap small">{r.detail || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {app.infoRequests.length > 0 && (
        <section className="card">
          <h2>Information requests</h2>
          <ul className="timeline">
            {app.infoRequests.map((r) => <li key={r.id}><div>{r.message}</div><div className="small muted">{fmtDateTime(r.requestedAt)} · {r.resolvedAt ? `answered ${fmtDateTime(r.resolvedAt)}` : "waiting for the user"}{r.items.length ? ` · ${r.items.join(", ")}` : ""}</div></li>)}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Status history</h2>
        <ul className="timeline">
          {[...app.history].reverse().map((h, i) => (
            <li key={i}><div><Pill value={h.from} /> → <Pill value={h.to} /></div><div className="small muted">{fmtDateTime(h.at)} · {h.byType}{h.by ? ` ${h.by}` : ""}</div>{h.reason && <div className="small">{h.reason}</div>}</li>
          ))}
        </ul>
        {app.overrides.length > 0 && (
          <>
            <h3 style={{ marginTop: 12 }}>Overrides</h3>
            {app.overrides.map((o, i) => <div key={i} className="small">{o.requirementKeys.join(", ")} · {o.reason} · by {o.by}{o.approvedBy ? `, approved by ${o.approvedBy}` : ""} · {fmtDateTime(o.at)}</div>)}
          </>
        )}
      </section>

      {decision && (
        <DecisionDialog
          decision={decision}
          detail={detail}
          onClose={() => setDecision(null)}
          onDone={() => { setDecision(null); onChanged(); }}
        />
      )}
    </div>
  );
}

function DecisionDialog({ decision, detail, onClose, onDone }: { decision: Decision; detail: UserDetail; onClose: () => void; onDone: () => void }) {
  const { can } = useAuth();
  const app = detail.application;
  const { run, busy } = useAction();
  const [reason, setReason] = useState("");
  const [userMessage, setUserMessage] = useState("");
  const [items, setItems] = useState("");
  const [allowReapply, setAllowReapply] = useState(true);
  const [reapplyAfterDays, setReapplyAfterDays] = useState(30);
  const [waitReason, setWaitReason] = useState("capacity");
  const [priority, setPriority] = useState(0);
  const unmet = detail.requirements.filter((r) => r.mandatory && !r.satisfied);
  const [overrideKeys, setOverrideKeys] = useState<string[]>([]);
  const blockedByUnmet = decision === "approve" && unmet.some((r) => !overrideKeys.includes(r.key));
  const reasonNeeded = decision !== "approve" || overrideKeys.length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const base = { expectedVersion: app.version };
    let body: Record<string, unknown>;
    switch (decision) {
      case "approve": body = { ...base, note: reason || undefined, ...(overrideKeys.length ? { override: { requirementKeys: overrideKeys, reason } } : {}) }; break;
      case "reject": body = { ...base, reason, userMessage: userMessage || undefined, allowReapply, reapplyAfterDays }; break;
      case "request-info": body = { ...base, message: reason, items: items.split(",").map((s) => s.trim()).filter(Boolean) }; break;
      case "waitlist": body = { ...base, reason: waitReason, note: reason || undefined, priority }; break;
      default: body = { ...base, reason };
    }
    const result = await run(() => adminApi.appAction(app.id, decision, body));
    if (!result) return;
    if (result.pendingOverrideId) window.alert(result.message || "Override sent for a second administrator's approval.");
    onDone();
  };

  const titles: Record<Decision, string> = { approve: "Approve application", reject: "Reject application", "request-info": "Request more information", waitlist: "Move to waitlist", escalate: "Escalate to a senior admin", reopen: "Reopen application" };

  return (
    <Dialog title={titles[decision]} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {decision === "approve" && unmet.length > 0 && (
          <div className="banner warn">
            <p style={{ marginTop: 0 }}>These mandatory requirements aren't met. Approving needs an override{unmet.some((r) => r.highRisk) ? "; high-risk ones also need a second administrator to agree" : ""}.</p>
            {unmet.map((r) => (
              <label key={r.key} className="row">
                <input
                  type="checkbox"
                  disabled={!r.overridable || !can("applications.override")}
                  checked={overrideKeys.includes(r.key)}
                  onChange={(e) => setOverrideKeys((k) => (e.target.checked ? [...k, r.key] : k.filter((x) => x !== r.key)))}
                />
                {r.label} {r.highRisk && <span className="pill bad">high risk</span>} {!r.overridable && <span className="small">(can't be overridden)</span>}
              </label>
            ))}
            {!can("applications.override") && <p className="small">Your role can't override requirements.</p>}
          </div>
        )}
        {decision === "waitlist" && (
          <>
            <label className="field"><span>Reason</span>
              <select className="input" value={waitReason} onChange={(e) => setWaitReason(e.target.value)}>{Object.entries(WAITLIST_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="field"><span>Priority (0–100, higher is admitted first)</span><input className="input" type="number" min={0} max={100} value={priority} onChange={(e) => setPriority(Number(e.target.value))} /></label>
          </>
        )}
        <label className="field">
          <span>
            {decision === "approve" ? (overrideKeys.length ? "Override justification (required, audited)" : "Note (optional)") : decision === "request-info" ? "Message to the applicant (required)" : decision === "waitlist" ? `Internal note${waitReason === "other" ? " (required)" : " (optional)"}` : "Reason (required, audited)"}
          </span>
          <textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} />
        </label>
        {decision === "request-info" && <label className="field"><span>Items needed (comma separated, optional)</span><input className="input" value={items} onChange={(e) => setItems(e.target.value)} placeholder="e.g. GST certificate, clearer profile photo" /></label>}
        {decision === "reject" && (
          <>
            <label className="field"><span>Message shown to the user (optional; otherwise a neutral message is used)</span><textarea className="input" value={userMessage} onChange={(e) => setUserMessage(e.target.value)} maxLength={1000} /></label>
            <label className="row"><input type="checkbox" checked={allowReapply} onChange={(e) => setAllowReapply(e.target.checked)} /> Allow re-applying after <input className="input" style={{ width: 80 }} type="number" min={0} max={365} value={reapplyAfterDays} onChange={(e) => setReapplyAfterDays(Number(e.target.value))} disabled={!allowReapply} /> days</label>
          </>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            className={`btn ${decision === "reject" ? "danger solid" : "primary"}`}
            disabled={busy || blockedByUnmet || (reasonNeeded && decision !== "waitlist" && reason.trim().length < 5) || (decision === "waitlist" && waitReason === "other" && reason.trim().length < 5)}
          >
            {busy ? "Saving…" : titles[decision].split(" ")[0]}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function OverridesPage() {
  const { admin } = useAuth();
  const { data, error, loading, reload } = useAsync(() => adminApi.overrides(), []);
  const ask = useReason();
  const { run, busy } = useAction();

  const decide = async (id: string, applicationId: string, decision: "approve" | "reject") => {
    const reason = await ask({ title: `${decision === "approve" ? "Approve" : "Reject"} override`, confirmLabel: decision === "approve" ? "Approve override" : "Reject override", danger: decision === "reject", body: decision === "approve" ? <p>The application will be approved with these requirements waived. This needs your authenticator code.</p> : undefined });
    if (!reason) return;
    const ok = await run(async () => {
      const { application } = await adminApi.application(applicationId);
      return adminApi.decideOverride(id, { decision, reason, expectedVersion: application.version });
    }, decision === "approve" ? "Override approved and application approved." : "Override rejected.");
    if (ok) reload();
  };

  return (
    <>
      <div className="adm-head"><h1>Override approvals</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      <p className="muted small" style={{ marginBottom: 12 }}>High-risk requirement overrides need a second administrator. You can't decide your own requests.</p>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading />}
      {data && (data.overrides.length === 0 ? <div className="card"><Empty title="Nothing waiting">No pending override requests.</Empty></div> : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Requested</th><th>Requirements</th><th>Justification</th><th>Requested by</th><th></th></tr></thead>
            <tbody>
              {data.overrides.map((o) => (
                <tr key={o.id}>
                  <td>{fmtDateTime(o.requestedAt)}</td>
                  <td>{o.requirementKeys.map(humanize).join(", ")}</td>
                  <td className="wrap">{o.reason}</td>
                  <td>{o.requestedBy === admin.id ? "You" : o.requestedBy}</td>
                  <td>
                    <div className="row">
                      <button className="btn link" onClick={() => go(`applications/${o.applicationId}`)}>Review</button>
                      {o.requestedBy !== admin.id && (
                        <>
                          <button className="btn primary" disabled={busy} onClick={() => decide(o.id, o.applicationId, "approve")}>Approve</button>
                          <button className="btn danger" disabled={busy} onClick={() => decide(o.id, o.applicationId, "reject")}>Reject</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
