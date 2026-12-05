import { useEffect, useMemo, useState } from "react";
import { adminApi, type Dashboard, type Metric } from "../api";
import { ErrorState, Loading, fmtDateTime, fmtInr, fmtNum, go, humanize, useAsync, useAuth } from "../ui";

const USER_TILES = [
  "all", "brands", "creators", "registered_today", "registered_week", "registered_month",
  "approved", "pending", "under_review", "info_required", "waitlisted", "rejected",
  "not_submitted", "suspended", "blocked", "active_today", "active_7d", "active_30d",
  "onboarding_incomplete", "email_verified", "identity_verified", "social_connected",
];

const OPS: { key: string; label: string; money?: boolean; link?: string }[] = [
  { key: "pendingApplications", label: "Applications awaiting review", link: "applications" },
  { key: "pendingVerificationDocuments", label: "Documents awaiting review", link: "documents" },
  { key: "openWaitlistEntries", label: "Open waitlist entries", link: "waitlist" },
  { key: "activeSupportTickets", label: "Open support tickets", link: "support" },
  { key: "instantBookings", label: "Instant bookings", link: "bookings" },
  { key: "scheduledBookings", label: "Scheduled bookings", link: "bookings" },
  { key: "pendingBookings", label: "Pending bookings", link: "bookings" },
  { key: "completedBookings", label: "Completed bookings", link: "bookings" },
  { key: "cancelledBookings", label: "Declined / rejected bookings", link: "bookings" },
  { key: "disputedBookings", label: "Booking issues to decide", link: "bookings?status=disputed" },
  { key: "campaignsTotal", label: "Campaigns", link: "campaigns" },
  { key: "campaignsActive", label: "Active campaigns", link: "campaigns" },
  { key: "completedBookingValue", label: "Completed booking value", money: true },
  { key: "estimatedCommission", label: "Estimated platform fee", money: true },
  { key: "pendingPayouts", label: "Pending withdrawal requests", link: "finance" },
  { key: "successfulTransactions", label: "Successful payments" },
  { key: "failedTransactions", label: "Failed payments" },
  { key: "pendingPayments", label: "Pending payments" },
  { key: "refundRequests", label: "Refund requests" },
];

export function DashboardPage() {
  const { can } = useAuth();
  const [filters, setFilters] = useState({ role: "", city: "", accountStatus: "", from: "", to: "" });
  const { data, error, loading, reload } = useAsync(() => adminApi.dashboard(filters), [JSON.stringify(filters)]);

  // Near-real-time: refresh every 60 s while the tab is visible.
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === "visible" && reload(), 60_000);
    return () => window.clearInterval(t);
  }, [reload]);

  const set = (k: keyof typeof filters) => (e: { target: { value: string } }) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const userLink = (segment: string) => go("users", { segment, role: filters.role, city: filters.city, accountStatus: filters.accountStatus, from: filters.from, to: filters.to });

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted small">{data ? `Updated ${fmtDateTime(data.generatedAt)} · times in IST` : " "}</p>
        </div>
        <button className="btn" onClick={reload} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </div>
      <div className="filters" role="group" aria-label="Dashboard filters">
        <select className="input" value={filters.role} onChange={set("role")} aria-label="Role">
          <option value="">All roles</option><option value="brand">Brands</option><option value="creator">Creators</option>
        </select>
        <input className="input" placeholder="City" value={filters.city} onChange={set("city")} aria-label="City" />
        <select className="input" value={filters.accountStatus} onChange={set("accountStatus")} aria-label="Account status">
          <option value="">Any account status</option>
          {["restricted", "active", "suspended", "blocked", "deactivated", "deletion_pending"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <label className="row small muted">From <input className="input" type="date" value={filters.from} onChange={set("from")} /></label>
        <label className="row small muted">To <input className="input" type="date" value={filters.to} onChange={set("to")} /></label>
        {Object.values(filters).some(Boolean) && <button className="btn link" onClick={() => setFilters({ role: "", city: "", accountStatus: "", from: "", to: "" })}>Clear filters</button>}
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={6} />}
      {data && <DashboardBody data={data} onSegment={userLink} canSeeUsers={can("users.read")} />}
    </>
  );
}

function DashboardBody({ data, onSegment, canSeeUsers }: { data: Dashboard; onSegment: (s: string) => void; canSeeUsers: boolean }) {
  const days = useMemo(() => {
    const map = new Map<string, { brand: number; creator: number }>();
    for (const r of data.trends.registrations) {
      const e = map.get(r.day) || { brand: 0, creator: 0 };
      if (r.role === "brand") e.brand += r.count; else e.creator += r.count;
      map.set(r.day, e);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [data]);
  const max = Math.max(1, ...days.map(([, v]) => v.brand + v.creator));
  const decisions = useMemo(() => {
    const t: Record<string, number> = { approved: 0, rejected: 0, waitlisted: 0 };
    for (const d of data.trends.decisions) t[d.decision] = (t[d.decision] || 0) + d.count;
    return t;
  }, [data]);
  const funnelMax = Math.max(1, data.funnel[0]?.value || 0);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <section>
        <h2 style={{ marginBottom: 10 }}>Users</h2>
        <div className="kpis">
          {USER_TILES.filter((k) => data.users[k]).map((k) => {
            const m = data.users[k];
            return (
              <button key={k} className="kpi" title={m.definition} onClick={() => canSeeUsers && onSegment(k)} disabled={!canSeeUsers}>
                <div className="v">{fmtNum(m.total)}</div>
                <div className="l">{m.label}</div>
                <div className="s">{fmtNum(m.brand)} brands · {fmtNum(m.creator)} creators</div>
              </button>
            );
          })}
          <div className="kpi" title={data.administrators.definition}>
            <div className="v">{fmtNum(data.administrators.value)}</div>
            <div className="l">Active administrators</div>
          </div>
        </div>
      </section>

      <div className="grid2">
        <section className="card">
          <h2>Registrations ({fmtNum(days.reduce((a, [, v]) => a + v.brand + v.creator, 0))})</h2>
          {days.length === 0 ? <p className="muted">No registrations in this period.</p> : (
            <>
              <div className="chart" role="img" aria-label="Daily registrations, brands dark and creators blue">
                {days.map(([day, v]) => (
                  <div key={day} title={`${day}: ${v.brand} brands, ${v.creator} creators`}>
                    <div className="b c" style={{ height: `${(v.brand / max) * 100}%` }} />
                    <div className="b" style={{ height: `${(v.creator / max) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div className="spread small muted"><span>{days[0][0]}</span><span>■ brands <span style={{ color: "var(--lime)" }}>■</span> creators</span><span>{days[days.length - 1][0]}</span></div>
            </>
          )}
        </section>
        <section className="card">
          <h2>Funnel</h2>
          <div className="bars">
            {data.funnel.map((f) => (
              <div className="r" key={f.step}>
                <span className="small">{f.step}</span>
                <div><div className="bar" style={{ width: `${(f.value / funnelMax) * 100}%` }} /></div>
                <span className="num small" style={{ textAlign: "right" }}>{fmtNum(f.value)}</span>
              </div>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            Decisions in period: {fmtNum(decisions.approved)} approved · {fmtNum(decisions.rejected)} rejected · {fmtNum(decisions.waitlisted)} waitlisted
          </p>
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <h2>Top cities</h2>
          {data.geography.length === 0 ? <p className="muted">No users match these filters.</p> : (
            <table className="tbl"><thead><tr><th>City</th><th>Brands</th><th>Creators</th></tr></thead>
              <tbody>{data.geography.map((g) => <tr key={g.city}><td>{g.city}</td><td className="num">{fmtNum(g.brand)}</td><td className="num">{fmtNum(g.creator)}</td></tr>)}</tbody>
            </table>
          )}
        </section>
        <section className="card">
          <h2>Recent admin activity</h2>
          {data.recentActivity === null ? <p className="muted">Needs the audit.read permission.</p> : data.recentActivity.length === 0 ? <p className="muted">No admin actions yet.</p> : (
            <ul className="timeline">
              {data.recentActivity.map((a) => (
                <li key={a.id}><div>{humanize(a.action)} {a.result !== "success" && <span className="pill bad">{a.result}</span>}</div><div className="small muted">{fmtDateTime(a.at)} · {a.targetType} {a.targetId}</div></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <h2 style={{ marginBottom: 10 }}>Operations & finance</h2>
        <p className="small muted" style={{ marginBottom: 10 }}>Not affected by the filters above. Tiles marked "Not available" have no real data source yet.</p>
        <div className="kpis">
          {OPS.map((o) => {
            const m: Metric | undefined = data.operations[o.key];
            if (!m) return null;
            const na = m.value === null;
            return (
              <button key={o.key} className={`kpi${na ? " na" : ""}`} title={m.unavailableReason || m.definition} onClick={() => o.link && go(o.link)} disabled={!o.link}>
                <div className="v">{na ? "Not available" : o.money ? fmtInr(m.value) : fmtNum(m.value)}</div>
                <div className="l">{o.label}</div>
                {(m.unavailableReason || m.definition) && <div className="s">{m.unavailableReason || m.definition}</div>}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
