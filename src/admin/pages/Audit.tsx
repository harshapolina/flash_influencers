import { useState } from "react";
import { adminApi, type AuditEvent } from "../api";
import { Dialog, Empty, ErrorState, JsonBlock, Loading, Pager, Pill, downloadBlob, fmtDateTime, go, useAction, useAsync, useAuth } from "../ui";

const KEYS = ["action", "category", "actorId", "targetId", "result", "from", "to", "page"] as const;

export function AuditPage({ query }: { query: URLSearchParams }) {
  const { can } = useAuth();
  const p = Object.fromEntries(KEYS.map((k) => [k, query.get(k) || ""])) as Record<(typeof KEYS)[number], string>;
  const page = Number(p.page) || 1;
  const { data, error, loading, reload } = useAsync(() => adminApi.audit({ ...p, page, pageSize: 50 }), [query.toString()]);
  const [open, setOpen] = useState<AuditEvent | null>(null);
  const [verify, setVerify] = useState<{ ok: boolean; checked: number; problems: { seq: number; problem: string }[] } | null>(null);
  const { run, busy } = useAction();
  const set = (patch: Partial<typeof p>) => go("audit", { ...p, page: 1, ...patch });

  return (
    <>
      <div className="adm-head">
        <div><h1>Audit log</h1><p className="small muted">Append-only. Each record is signed and chained by sequence number.</p></div>
        <div className="row">
          <button className="btn" disabled={busy} onClick={async () => { const r = await run(() => adminApi.verifyAudit()); if (r) setVerify(r); }}>Verify integrity</button>
          {can("users.export") && <button className="btn" disabled={busy} onClick={() => run(async () => downloadBlob(await adminApi.exportAudit(p), "orbitly-audit.csv"), "Audit export downloaded.")}>Export CSV</button>}
        </div>
      </div>
      {verify && (
        <div className={`banner ${verify.ok ? "ok" : "bad"}`} role="status">
          {verify.ok ? `All ${verify.checked} records verified: no gaps, no altered records.` : `${verify.problems.length} problem(s) in ${verify.checked} records: ${verify.problems.slice(0, 5).map((x) => `#${x.seq} ${x.problem}`).join("; ")}`}
        </div>
      )}
      <div className="filters">
        <input className="input" placeholder="Action (e.g. application.approve)" defaultValue={p.action} onBlur={(e) => e.target.value !== p.action && set({ action: e.target.value })} aria-label="Action" />
        <select className="input" value={p.category} onChange={(e) => set({ category: e.target.value })} aria-label="Category">
          <option value="">All categories</option>{["auth", "security", "admin", "application", "document", "waitlist", "user", "privacy", "settings", "support", "data"].map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className="input" value={p.result} onChange={(e) => set({ result: e.target.value })} aria-label="Result"><option value="">Any result</option><option>success</option><option>failure</option><option>denied</option></select>
        <input className="input" placeholder="Actor ID" defaultValue={p.actorId} onBlur={(e) => e.target.value !== p.actorId && set({ actorId: e.target.value })} aria-label="Actor ID" />
        <input className="input" placeholder="Target ID" defaultValue={p.targetId} onBlur={(e) => e.target.value !== p.targetId && set({ targetId: e.target.value })} aria-label="Target ID" />
        <input className="input" type="date" value={p.from} onChange={(e) => set({ from: e.target.value })} aria-label="From" />
        <input className="input" type="date" value={p.to} onChange={(e) => set({ to: e.target.value })} aria-label="To" />
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={10} />}
      {data && (
        <>
          <div className="tbl-wrap">
            {data.events.length === 0 ? <Empty title="No events match" /> : (
              <table className="tbl">
                <thead><tr><th>#</th><th>Time (IST)</th><th>Actor</th><th>Action</th><th>Target</th><th>Result</th><th>Reason</th><th>IP</th></tr></thead>
                <tbody>
                  {data.events.map((e) => (
                    <tr key={e.id} className="clickable" onClick={() => setOpen(e)}>
                      <td className="num">{e.seq}</td>
                      <td>{fmtDateTime(e.at)}</td>
                      <td className="small">{e.actorType} <span className="mono">{e.actorId}</span></td>
                      <td className="mono">{e.action}</td>
                      <td className="small">{e.targetType} <span className="mono">{e.targetId}</span></td>
                      <td><Pill value={e.result} /></td>
                      <td className="wrap small">{e.reason}</td>
                      <td className="mono">{e.ip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(n) => go("audit", { ...p, page: n })} />
        </>
      )}
      {open && (
        <Dialog title={`Audit #${open.seq} · ${open.action}`} onClose={() => setOpen(null)} wide>
          <dl className="dl">
            <dt>Time</dt><dd>{fmtDateTime(open.at)}</dd>
            <dt>Actor</dt><dd>{open.actorType} {open.actorId} {open.actorRoles?.length ? `(${open.actorRoles.join(", ")})` : ""}</dd>
            <dt>Target</dt><dd>{open.targetType} {open.targetId}</dd>
            <dt>Result</dt><dd>{open.result}</dd>
            <dt>Reason</dt><dd>{open.reason || "—"}</dd>
            <dt>Request</dt><dd className="mono">{open.requestId} · {open.ip}</dd>
          </dl>
          <div className="grid2">
            <div><h3>Before</h3><JsonBlock value={open.before} /></div>
            <div><h3>After</h3><JsonBlock value={open.after} /></div>
          </div>
          {open.meta !== undefined && <div><h3>Details</h3><JsonBlock value={open.meta} /></div>}
        </Dialog>
      )}
    </>
  );
}
