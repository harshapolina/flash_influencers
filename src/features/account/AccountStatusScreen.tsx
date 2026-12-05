import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, type AccountStatusInfo, type ApiUser, type SupportTicketSummary } from "../../lib/api";
import "./account-status.css";

/**
 * Shown to signed-in users whose account can't use the marketplace yet (draft, in review,
 * more info needed, waitlisted, rejected, deactivated…). Everything here comes from
 * /api/account/status; the server enforces the same rules on every request.
 */
export function AccountStatusScreen({ user, onApproved, onSignOut }: { user: ApiUser; onApproved: () => void; onSignOut: () => void }) {
  const [info, setInfo] = useState<AccountStatusInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await api.accountStatus();
      setInfo(next);
      setError("");
      if (next.accountStatus === "active" && next.applicationStatus === "approved") onApproved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your account status.");
    }
  }, [onApproved]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      setNotice(done);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!info) {
    return (
      <div className="stage"><div className="mobile-app acs">
        <div className="acs-body">
          {error ? <div className="acs-banner bad">{error} <button className="acs-link" onClick={load}>Try again</button></div> : <p className="acs-muted">Loading your account…</p>}
          <button className="acs-link" onClick={onSignOut}>Sign out</button>
        </div>
      </div></div>
    );
  }

  const head = headline(info);
  const can = (c: string) => info.capabilities.includes(c);
  const missing = info.requirements.filter((r) => r.mandatory && !r.satisfied);

  return (
    <div className="stage">
      <div className="mobile-app acs">
        <div className="acs-body">
          <header className="acs-head">
            <span className={`acs-chip ${head.tone}`}>{head.chip}</span>
            <h1>{head.title}</h1>
            <p>{info.message || head.body}</p>
          </header>

          {notice && <div className="acs-banner" role="status">{notice}</div>}

          {info.application.reason && (
            <section className="acs-card">
              <h2>Message from Orbitly</h2>
              <p>{info.application.reason}</p>
            </section>
          )}

          {info.application.infoRequests.length > 0 && (
            <section className="acs-card warn">
              <h2>We need a bit more</h2>
              {info.application.infoRequests.map((r) => (
                <div key={r.id} className="acs-item">
                  <p>{r.message}</p>
                  {r.items.length > 0 && <ul>{r.items.map((i) => <li key={i}>{i}</li>)}</ul>}
                </div>
              ))}
              {can("application.resubmit") && (
                <button className="acs-btn primary" disabled={busy} onClick={() => act(api.resubmitApplication, "Sent back for review. We'll let you know.")}>
                  I've updated everything — resubmit
                </button>
              )}
            </section>
          )}

          {info.waitlist && (
            <section className="acs-card">
              <h2>Your waitlist spot</h2>
              {info.waitlist.reason && <p>{info.waitlist.reason}.</p>}
              {info.waitlist.queue && <p className="acs-big">#{info.waitlist.queue.position} <span>of {info.waitlist.queue.total}</span></p>}
              <p className="acs-muted">Joined {new Date(info.waitlist.enteredAt).toLocaleDateString("en-IN")}. Your place depends on your city, category and when you joined.</p>
              {info.waitlist.invitation && (
                <div className="acs-banner ok">
                  <p>You're invited! Accept before {new Date(info.waitlist.invitation.expiresAt).toLocaleString("en-IN")}.</p>
                  <button className="acs-btn primary" disabled={busy || !can("invitation.accept")} onClick={() => act(() => api.acceptInvitation(), "Invitation accepted. Your application is back in review.")}>
                    Accept invitation
                  </button>
                </div>
              )}
            </section>
          )}

          <section className="acs-card">
            <h2>Your checklist</h2>
            {missing.length === 0 ? <p className="acs-muted">Everything required is done.</p> : <p className="acs-muted">{missing.length} required item(s) left.</p>}
            <ul className="acs-list">
              {info.requirements.map((r) => (
                <Requirement key={r.key} req={r} info={info} user={user} canUpload={can("documents.upload")} onChanged={load} />
              ))}
            </ul>
          </section>

          <div className="acs-actions">
            {info.application.canReapply && can("application.reapply") && (
              <button className="acs-btn primary" disabled={busy} onClick={() => act(api.reapply, "Application sent. We'll review it again.")}>Apply again</button>
            )}
            {info.application.reapplyAfter && !info.application.canReapply && (
              <p className="acs-muted">You can apply again after {new Date(info.application.reapplyAfter).toLocaleDateString("en-IN")}.</p>
            )}
            {(info.accountStatus === "deactivated" || info.accountStatus === "deletion_pending") && (
              <button className="acs-btn primary" disabled={busy} onClick={() => act(api.reactivateAccount, "Welcome back.")}>
                {info.accountStatus === "deactivated" ? "Reactivate my account" : "Cancel account deletion"}
              </button>
            )}
            {can("support.contact") && <button className="acs-btn" onClick={() => setSupportOpen((v) => !v)}>{supportOpen ? "Close support" : info.applicationStatus === "rejected" ? "Appeal or contact support" : "Contact support"}</button>}
            {can("application.withdraw") && ["pending_review", "under_review", "info_required", "submitted"].includes(info.applicationStatus) && (
              <button className="acs-link" disabled={busy} onClick={() => window.confirm("Withdraw your application? You can apply again later.") && act(api.withdrawApplication, "Application withdrawn.")}>Withdraw application</button>
            )}
            <button className="acs-link" onClick={onSignOut}>Sign out</button>
          </div>

          {supportOpen && <Support appeal={info.applicationStatus === "rejected"} />}
        </div>
      </div>
    </div>
  );
}

function headline(info: AccountStatusInfo): { chip: string; title: string; body: string; tone: string } {
  if (info.accountStatus === "blocked") return { chip: "Blocked", title: "Your account is blocked", body: "Contact support if you think this is a mistake.", tone: "bad" };
  if (info.accountStatus === "deactivated") return { chip: "Deactivated", title: "Your account is deactivated", body: "Reactivate it any time to pick up where you left off.", tone: "warn" };
  if (info.accountStatus === "deletion_pending") return { chip: "Deletion requested", title: "Your account is scheduled for deletion", body: "You can cancel this until it's processed.", tone: "bad" };
  switch (info.applicationStatus) {
    case "draft": return { chip: "Not submitted", title: "Finish your profile", body: "Complete the checklist below to send your application.", tone: "warn" };
    case "submitted":
    case "pending_review": return { chip: "In review", title: "Your application is in review", body: "We review every profile by hand. This usually takes 1–3 working days.", tone: "info" };
    case "under_review": return { chip: "Being reviewed", title: "A reviewer is looking at your profile", body: "We'll notify you as soon as there's a decision.", tone: "info" };
    case "info_required": return { chip: "Action needed", title: "We need a little more from you", body: "Update the items below, then resubmit.", tone: "warn" };
    case "waitlisted": return { chip: "Waitlisted", title: "You're on the waitlist", body: "We're opening Orbitly in phases. We'll invite you as soon as there's room.", tone: "warn" };
    case "rejected": return { chip: "Not approved", title: "Your application wasn't approved", body: "You can contact support to appeal.", tone: "bad" };
    case "withdrawn": return { chip: "Withdrawn", title: "You withdrew your application", body: "Apply again whenever you're ready.", tone: "warn" };
    default: return { chip: "Restricted", title: "Your account is restricted", body: "Contact support for help.", tone: "warn" };
  }
}

const STATE_LABEL: Record<string, string> = {
  met: "Done", approved: "Done", verified: "Verified", overridden: "Done", missing: "To do", pending: "To do", pending_review: "Waiting for review", under_review: "In review", uploaded: "Processing",
  rejected: "Rejected — upload a new one", replacement_required: "Please upload a new one", expired: "Expired — upload a new one", revoked: "Upload a new one", expiring: "Expiring soon",
};

function Requirement({ req, info, user, canUpload, onChanged }: { req: AccountStatusInfo["requirements"][number]; info: AccountStatusInfo; user: ApiUser; canUpload: boolean; onChanged: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const doc = req.documentType ? info.documents.find((d) => d.type === req.documentType) : undefined;
  const needsUpload = req.kind === "document" && !req.satisfied && (!doc || ["rejected", "replacement_required", "expired", "revoked"].includes(doc.status));

  const upload = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) return setMsg("That file is over 8 MB.");
    setBusy(true);
    setMsg("");
    try {
      await api.uploadDocument(req.documentType!, file);
      setMsg("Uploaded. We'll review it shortly.");
      onChanged();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <li className={`acs-req ${req.satisfied ? "done" : ""}`}>
      <span className="acs-tick" aria-hidden="true">{req.satisfied ? "✓" : ""}</span>
      <div className="acs-req-body">
        <div className="acs-req-title">{req.label}{!req.mandatory && <span className="acs-muted"> (optional)</span>}</div>
        <div className="acs-muted">{STATE_LABEL[req.state] || req.state}{doc?.rejectionReason && !req.satisfied ? ` · ${doc.rejectionReason}` : ""}</div>
        {req.key.endsWith("email") && !req.satisfied && <EmailVerify email={user.email} onDone={onChanged} />}
        {needsUpload && canUpload && (
          <>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <button className="acs-btn small" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? "Uploading…" : doc ? "Upload a new file" : "Upload"}</button>
            <div className="acs-muted small">JPG, PNG, WebP or PDF, up to 8 MB.</div>
          </>
        )}
        {!req.satisfied && req.kind !== "document" && !req.key.endsWith("email") && req.description && <div className="acs-muted small">{req.description}</div>}
        {msg && <div className="small">{msg}</div>}
      </div>
    </li>
  );
}

function EmailVerify({ email, onDone }: { email: string; onDone: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    setMsg("");
    try {
      const r = await api.sendOtp(email, "verify");
      setSent(true);
      setMsg(r.message || "Code sent.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't send the code.");
    } finally {
      setBusy(false);
    }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.verifyOtp(email, code);
      if (!r.verified) throw new Error("That code didn't work.");
      setMsg("Email verified.");
      onDone();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "That code didn't work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="acs-inline">
      {!sent ? (
        <button className="acs-btn small" disabled={busy} onClick={send}>Send code to {email}</button>
      ) : (
        <form onSubmit={verify} className="acs-row">
          <input className="acs-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          <button className="acs-btn small primary" disabled={busy || code.length !== 6}>Verify</button>
        </form>
      )}
      {msg && <div className="small">{msg}</div>}
    </div>
  );
}

function Support({ appeal }: { appeal: boolean }) {
  const [tickets, setTickets] = useState<SupportTicketSummary[] | null>(null);
  const [subject, setSubject] = useState(appeal ? "Appeal my application decision" : "");
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.supportTickets().then((r) => setTickets(r.tickets), () => setTickets([])), []);
  useEffect(() => { void load(); }, [load]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      await api.contactSupport({ subject, message, category: appeal ? "appeal" : "application" });
      setMessage("");
      setMsg("Sent. We'll reply here and by email.");
      void load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="acs-card">
      <h2>{appeal ? "Appeal or ask a question" : "Contact support"}</h2>
      <form onSubmit={submit} className="acs-form">
        <input className="acs-input" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} minLength={3} maxLength={120} required />
        <textarea className="acs-input" placeholder="How can we help?" value={message} onChange={(e) => setMessage(e.target.value)} minLength={5} maxLength={4000} required rows={4} />
        <button className="acs-btn primary" disabled={busy}>Send</button>
      </form>
      {msg && <p className="small">{msg}</p>}
      {tickets && tickets.length > 0 && (
        <ul className="acs-tickets">
          {tickets.map((t) => (
            <li key={t.id}>
              <div className="acs-req-title">{t.subject} <span className="acs-muted">· {t.status.replace("_", " ")}</span></div>
              {t.messages.map((m, i) => <p key={i} className={m.fromType === "admin" ? "acs-reply" : "acs-muted"}>{m.fromType === "admin" ? "Orbitly: " : "You: "}{m.text}</p>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
