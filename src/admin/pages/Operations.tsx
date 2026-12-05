import { useState } from "react";
import { adminApi, type Ticket } from "../api";
import { Dialog, Empty, ErrorState, Loading, Pager, Pill, fmtDateTime, fmtInr, go, humanize, useAction, useAsync, useAuth, useReason } from "../ui";

const s = (v: unknown) => (v === undefined || v === null || v === "" ? "—" : String(v));

const BOOKING_STATUSES = ["disputed", "pending", "accepted", "in_progress", "delivered", "completed", "cancelled", "refunded", "expired", "declined", "rejected"];

export function BookingsPage({ query }: { query?: URLSearchParams }) {
  const [f, setF] = useState({ status: query?.get("status") || "", type: "", page: 1 });
  const { data, error, loading, reload } = useAsync(() => adminApi.bookings({ ...f, pageSize: 25 }), [JSON.stringify(f)]);
  const issues = f.status === "disputed";
  return (
    <>
      <div className="adm-head"><h1>{issues ? "Booking issues" : "Bookings"}</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      <div className="filters">
        <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })} aria-label="Status">
          <option value="">All statuses</option>{BOOKING_STATUSES.map((x) => <option key={x} value={x}>{x === "disputed" ? "Issue raised · needs a decision" : humanize(x)}</option>)}
        </select>
        <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, page: 1 })} aria-label="Type"><option value="">All types</option><option value="instant">Instant</option><option value="scheduled">Scheduled</option></select>
      </div>
      {issues && <div className="banner info">The brand or creator raised a problem, so the payment is frozen. Read the issue, talk to both sides if needed, then refund the brand or pay the creator. Both are told straight away.</div>}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          {issues ? (
            data.bookings.length === 0 ? <div className="tbl-wrap"><Empty title="No open issues">When a brand or creator reports a problem with a booking, it shows up here.</Empty></div> : (
              <div className="stack">{data.bookings.map((b) => <DisputeCard key={s(b.id)} booking={b} onDone={reload} />)}</div>
            )
          ) : (
            <div className="tbl-wrap">
              {data.bookings.length === 0 ? <Empty title="No bookings" /> : (
                <table className="tbl">
                  <thead><tr><th>Booking</th><th>Type</th><th>Status</th><th>Brand</th><th>Creator</th><th>Price</th><th>Created</th><th>Closed reason</th></tr></thead>
                  <tbody>
                    {data.bookings.map((b) => (
                      <tr key={s(b.id)} className={b.status === "disputed" ? "clickable" : undefined} onClick={b.status === "disputed" ? () => setF({ ...f, status: "disputed", page: 1 }) : undefined}>
                        <td className="mono">{s(b.id)}</td>
                        <td>{humanize(s(b.bookingType))}</td>
                        <td><Pill value={s(b.status)} /></td>
                        <td>{b.brandUserId ? <button className="btn link" onClick={(e) => { e.stopPropagation(); go(`users/${s(b.brandUserId)}`); }}>{s(b.brandName || b.brandUserId)}</button> : s(b.brandName)}</td>
                        <td>{b.creatorUserId ? <button className="btn link" onClick={(e) => { e.stopPropagation(); go(`users/${s(b.creatorUserId)}`); }}>{s(b.creatorName || b.creatorUserId)}</button> : s(b.creatorName || b.creatorId)}</td>
                        <td>{fmtInr(Number(b.price) || 0)}</td>
                        <td>{fmtDateTime(s(b.createdAt))}</td>
                        <td className="wrap small">{s(b.closedReason)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => setF({ ...f, page })} />
        </>
      )}
    </>
  );
}

/** One open issue: what was raised, by whom, and the two possible decisions. */
function DisputeCard({ booking: b, onDone }: { booking: Record<string, unknown>; onDone: () => void }) {
  const { can } = useAuth();
  const ask = useReason();
  const { run, busy } = useAction();
  const dispute = (b.dispute || {}) as { by?: string; reason?: string; at?: string };
  const brand = s(b.brandName);
  const creator = s(b.creatorName);
  const raisedBy = dispute.by === "brand" ? brand : dispute.by === "creator" ? creator : "—";
  const decide = async (outcome: "refund" | "release") => {
    const reason = await ask({
      title: outcome === "refund" ? `Refund ${brand}?` : `Pay ${creator}?`,
      body: <p className="muted">{outcome === "refund" ? `The money held for this booking goes back to ${brand} and the booking closes.` : `The booking is marked complete and ${creator} is paid.`} Both sides are notified. Write down why; it's kept in the audit log.</p>,
      confirmLabel: outcome === "refund" ? "Refund brand" : "Pay creator",
      danger: outcome === "refund",
    });
    if (!reason) return;
    const done = await run(() => adminApi.resolveBooking(s(b.id), outcome, reason), outcome === "refund" ? "Refunded the brand" : "Payment released to the creator");
    if (done) onDone();
  };
  return (
    <article className="card dispute-card">
      <div className="spread">
        <div>
          <div className="mono muted">{s(b.id)} · {humanize(s(b.bookingType))}</div>
          <h2>{brand} × {creator}</h2>
        </div>
        <strong className="num">{fmtInr(Number(b.price) || 0)}</strong>
      </div>
      <dl className="dl">
        <dt>Raised by</dt><dd>{raisedBy}{dispute.by ? ` (${dispute.by})` : ""}</dd>
        <dt>When</dt><dd>{dispute.at ? fmtDateTime(dispute.at) : "—"}</dd>
        <dt>Issue</dt><dd className="dispute-text">“{s(dispute.reason)}”</dd>
        <dt>Before the issue</dt><dd>{humanize(s(b.statusBeforeDispute))}</dd>
      </dl>
      {can("bookings.manage") ? (
        <div className="row dispute-actions">
          <button className="btn" disabled={busy} onClick={() => void decide("refund")}>Refund brand</button>
          <button className="btn primary" disabled={busy} onClick={() => void decide("release")}>Pay creator</button>
        </div>
      ) : <p className="muted small">You can view issues. Deciding needs the “Intervene in bookings” permission.</p>}
    </article>
  );
}

export function CampaignsPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAsync(() => adminApi.campaigns({ page, pageSize: 25 }), [page]);
  return (
    <>
      <div className="adm-head"><h1>Campaigns</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          <div className="tbl-wrap">
            {data.campaigns.length === 0 ? <Empty title="No campaigns" /> : (
              <table className="tbl">
                <thead><tr><th>Title</th><th>Status</th><th>Brand</th><th>Budget</th><th>Source</th><th>Created</th></tr></thead>
                <tbody>
                  {data.campaigns.map((c) => (
                    <tr key={s(c.id)}>
                      <td className="wrap">{s(c.title)}</td>
                      <td><Pill value={s(c.status)} /></td>
                      <td>{c.brandUserId ? <button className="btn link" onClick={() => go(`users/${s(c.brandUserId)}`)}>{s(c.brandName || c.brandUserId)}</button> : s(c.brandName)}</td>
                      <td>{c.budget !== undefined ? fmtInr(Number(c.budget) || 0) : "—"}</td>
                      <td>{s(c.source)}</td>
                      <td>{fmtDateTime(s(c.createdAt))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}

export function FinancePage() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAsync(() => adminApi.finance({ page, pageSize: 50 }), [page]);
  return (
    <>
      <div className="adm-head"><h1>Finance</h1></div>
      {data && <div className="banner warn">{data.notice}</div>}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          <div className="tbl-wrap">
            {data.ledger.length === 0 ? <Empty title="No ledger entries" /> : (
              <table className="tbl">
                <thead><tr><th>Entry</th><th>User</th><th>Description</th><th>Amount</th><th>Status (as recorded)</th><th>Date</th></tr></thead>
                <tbody>
                  {data.ledger.map((t) => (
                    <tr key={s(t.id)}>
                      <td className="mono">{s(t.id)}</td>
                      <td>{t.creatorUserId ? <button className="btn link" onClick={() => go(`users/${s(t.creatorUserId)}`)}>{s(t.name || t.creatorUserId)}</button> : "—"}</td>
                      <td>{s(t.desc)}</td>
                      <td className="num">{s(t.amount)}</td>
                      <td>{s(t.status)}</td>
                      <td>{fmtDateTime(s(t.createdAt))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}

export function SupportPage() {
  const [f, setF] = useState({ status: "open", page: 1 });
  const { data, error, loading, reload } = useAsync(() => adminApi.support({ ...f, pageSize: 25 }), [JSON.stringify(f)]);
  const [open, setOpen] = useState<Ticket | null>(null);
  return (
    <>
      <div className="adm-head"><h1>Support</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      <div className="filters">
        <select className="input" value={f.status} onChange={(e) => setF({ status: e.target.value, page: 1 })} aria-label="Status">
          <option value="">All</option>{["open", "in_progress", "resolved", "closed"].map((x) => <option key={x} value={x}>{humanize(x)}</option>)}
        </select>
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          <div className="tbl-wrap">
            {data.tickets.length === 0 ? <Empty title="No tickets">Nothing in this view.</Empty> : (
              <table className="tbl">
                <thead><tr><th>Subject</th><th>User</th><th>Category</th><th>Status</th><th>Updated</th></tr></thead>
                <tbody>
                  {data.tickets.map((t) => (
                    <tr key={t.id} className="clickable" onClick={() => setOpen(t)}>
                      <td className="wrap">{t.subject}</td>
                      <td>{t.user?.name || t.userId} {t.user && <Pill value={t.user.accountStatus} />}</td>
                      <td>{humanize(t.category)}</td>
                      <td><Pill value={t.status} /></td>
                      <td>{fmtDateTime(t.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => setF({ ...f, page })} />
        </>
      )}
      {open && <TicketDialog ticket={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />}
    </>
  );
}

function TicketDialog({ ticket, onClose, onDone }: { ticket: Ticket; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState(ticket.status === "open" ? "in_progress" : ticket.status);
  const { run, busy } = useAction();
  return (
    <Dialog title={ticket.subject} onClose={onClose} wide>
      <div className="row small"><button className="btn link" onClick={() => go(`users/${ticket.userId}`)}>{ticket.user?.name || ticket.userId}</button> · {humanize(ticket.category)} · <Pill value={ticket.status} /></div>
      <ul className="timeline">
        {ticket.messages.map((m, i) => <li key={i}><div style={{ whiteSpace: "pre-wrap" }}>{m.text}</div><div className="small muted">{m.fromType === "admin" ? "Support" : "User"} · {fmtDateTime(m.at)}</div></li>)}
      </ul>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (await run(() => adminApi.replyTicket(ticket.id, text, status), "Reply sent.")) onDone(); }}>
        <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to the user (they're notified)" maxLength={4000} />
        <div className="actions">
          <select className="input" style={{ width: "auto" }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Set status">{["open", "in_progress", "resolved", "closed"].map((x) => <option key={x} value={x}>{humanize(x)}</option>)}</select>
          <button className="btn primary" disabled={busy || !text.trim()}>Send reply</button>
        </div>
      </form>
    </Dialog>
  );
}

export function PrivacyPage() {
  const { data, error, loading, reload } = useAsync(() => adminApi.privacy(), []);
  const ask = useReason();
  const { run, busy } = useAction();
  const resolve = async (id: string, type: string, outcome: "completed" | "rejected") => {
    const reason = await ask({
      title: `${outcome === "completed" ? "Complete" : "Reject"} ${humanize(type)} request`,
      body: type === "deletion" && outcome === "completed" ? <p>Completing a deletion request anonymises the account and removes their documents. This can't be undone. Records the law requires us to keep (bookings, ledger, audit) are retained without personal details.</p> : undefined,
      confirmLabel: outcome === "completed" ? "Complete" : "Reject",
      danger: type === "deletion" && outcome === "completed",
      label: "Resolution (required; shared with the user)",
    });
    if (reason && (await run(() => adminApi.resolvePrivacy(id, outcome, reason), "Request resolved."))) reload();
  };
  return (
    <>
      <div className="adm-head"><h1>Privacy requests</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      <p className="small muted" style={{ marginBottom: 12 }}>Access, correction, deletion and consent-withdrawal requests under the DPDP Act.</p>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={6} />}
      {data && (data.requests.length === 0 ? <div className="card"><Empty title="No requests" /></div> : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Type</th><th>User</th><th>Status</th><th>Details</th><th>Received</th><th></th></tr></thead>
            <tbody>
              {data.requests.map((r) => (
                <tr key={s(r.id)}>
                  <td>{humanize(s(r.type))}</td>
                  <td><button className="btn link" onClick={() => go(`users/${s(r.userId)}`)}>{s(r.userId)}</button></td>
                  <td><Pill value={s(r.status)} /></td>
                  <td className="wrap small">{s(r.details || r.resolution)}</td>
                  <td>{fmtDateTime(s(r.createdAt))}</td>
                  <td>{["open", "pending", "in_progress"].includes(s(r.status)) && <div className="row"><button className="btn primary" disabled={busy} onClick={() => resolve(s(r.id), s(r.type), "completed")}>Complete</button><button className="btn" disabled={busy} onClick={() => resolve(s(r.id), s(r.type), "rejected")}>Reject</button></div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
