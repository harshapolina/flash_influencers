import { useEffect, useState } from "react";
import { absoluteUrl, adminApi, type DocumentRow } from "../api";
import { Dialog, Empty, ErrorState, Loading, Pill, downloadBlob, fmtDate, fmtDateTime, go, humanize, toApiError, useAction, useAsync, useAuth, useReason } from "../ui";

export function DocumentsPage({ id }: { id?: string }) {
  const { data, error, loading, reload } = useAsync(() => adminApi.documentQueue(), []);
  return (
    <>
      <div className="adm-head"><h1>Document review</h1><button className="btn" onClick={reload} disabled={loading}>Refresh</button></div>
      <p className="small muted" style={{ marginBottom: 12 }}>Files are stored encrypted, scanned for malware and opened through 2-minute links. Every view is recorded in the audit log.</p>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={6} />}
      {data && (data.documents.length === 0 ? <div className="card"><Empty title="Nothing to review">Uploaded documents waiting for review will appear here.</Empty></div> : (
        <>
        <ul className="queue-cards" aria-label="Documents waiting for review">
          {data.documents.map((d) => (
            <li key={d.id}>
              <button type="button" className="queue-card" onClick={() => go(`documents/${d.id}`)}>
                <span className="queue-card-main">
                  <strong>{d.userName || d.userId}</strong>
                  <span>{d.userRole ? `${humanize(d.userRole === "creator" ? "influencer" : d.userRole)} · ` : ""}{d.label} v{d.version}</span>
                  <small>Uploaded {fmtDateTime(d.uploadedAt)}</small>
                </span>
                <span className="queue-card-side"><Pill value={d.status} /><b>Review →</b></span>
              </button>
            </li>
          ))}
        </ul>
        <div className="tbl-wrap queue-table">
          <table className="tbl">
            <thead><tr><th>Document</th><th>User</th><th>Status</th><th>Scan</th><th>Uploaded</th><th></th></tr></thead>
            <tbody>
              {data.documents.map((d) => (
                <tr key={d.id} className="clickable" onClick={() => go(`documents/${d.id}`)}>
                  <td>{d.label} <span className="small muted">v{d.version}</span></td>
                  <td><button className="btn link" onClick={(e) => { e.stopPropagation(); go(`users/${d.userId}`); }}>{d.userName || d.userId}</button>{d.userRole && <span className="small muted"> · {d.userRole}</span>}</td>
                  <td><Pill value={d.status} /></td>
                  <td><Pill value={d.scanStatus} /></td>
                  <td>{fmtDateTime(d.uploadedAt)}</td>
                  <td><button className="btn">Review</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      ))}
      {id && <DocumentReview id={id} onClose={() => go("documents")} onChanged={reload} />}
    </>
  );
}

/** Document list inside a user's profile. */
export function DocumentList({ documents, onChanged }: { userId: string; documents: DocumentRow[]; onChanged: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);
  const shown = documents.filter((d) => showOld || !d.superseded);
  return (
    <section className="card">
      <div className="spread">
        <h2>Documents</h2>
        <label className="row small"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} /> Show earlier versions</label>
      </div>
      {shown.length === 0 ? <Empty title="No documents uploaded" /> : (
        <table className="tbl" style={{ marginTop: 8 }}>
          <thead><tr><th>Document</th><th>Version</th><th>Status</th><th>Scan</th><th>Uploaded</th><th>Expires</th><th></th></tr></thead>
          <tbody>
            {shown.map((d) => (
              <tr key={d.id}>
                <td>{d.label}</td>
                <td>v{d.version}{d.superseded && <span className="small muted"> (replaced)</span>}</td>
                <td><Pill value={d.status} /></td>
                <td><Pill value={d.scanStatus} /></td>
                <td>{fmtDate(d.uploadedAt)}</td>
                <td>{fmtDate(d.expiresAt)}</td>
                <td><button className="btn" onClick={() => setOpen(d.id)}>Open</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && <DocumentReview id={open} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </section>
  );
}

function DocumentReview({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const ask = useReason();
  const { run, busy } = useAction();
  const { data, error, reload } = useAsync(() => adminApi.document(id), [id]);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const doc = data?.document;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const view = async () => {
    setPreviewError("");
    try {
      const link = await adminApi.documentLink(id, "inline");
      const res = await fetch(absoluteUrl(link.url), { credentials: "same-origin" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Couldn't open the file.");
      const blob = await res.blob();
      setPreview({ url: URL.createObjectURL(blob), mime: link.mimeType });
    } catch (e) {
      setPreviewError(toApiError(e).message);
    }
  };

  const download = () => run(async () => {
    const link = await adminApi.documentLink(id, "attachment");
    const res = await fetch(absoluteUrl(link.url), { credentials: "same-origin" });
    if (!res.ok) throw new Error("Download failed.");
    downloadBlob(await res.blob(), `${doc?.type || "document"}-v${doc?.version}`);
  }, "Downloaded. Recorded in the audit log.");

  const act = async (action: "start-review" | "verify" | "reject" | "request-replacement" | "revoke") => {
    if (!doc) return;
    let reason: string | undefined;
    if (action !== "start-review" && action !== "verify") {
      const r = await ask({ title: `${humanize(action)}: ${doc.label}`, confirmLabel: humanize(action), danger: action !== "request-replacement", label: "Reason (required; shown to the user)" });
      if (!r) return;
      reason = r;
    } else if (action === "verify") {
      const r = await ask({ title: `Verify ${doc.label}`, confirmLabel: "Mark verified", required: false, label: "Note (optional)" });
      if (r === null) return;
      reason = r || undefined;
    }
    if (await run(() => adminApi.documentAction(id, action, { expectedRev: doc.rev ?? 0, reason }), "Document updated.")) {
      reload();
      onChanged();
    }
  };

  return (
    <Dialog title={doc ? `${doc.label} · v${doc.version}` : "Document"} onClose={onClose} wide>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {doc && (
        <>
          <div className="row small"><Pill value={doc.status} /> Scan: <Pill value={doc.scanStatus} /> · {doc.mimeType} · {doc.size ? (doc.size < 1024 ? `${doc.size} bytes` : `${Math.round(doc.size / 1024)} KB`) : ""} · uploaded {fmtDateTime(doc.uploadedAt)}</div>
          {doc.scanStatus === "infected" && <div className="banner bad">Malware was detected. The file can't be opened.</div>}
          {doc.scanStatus === "not_scanned" && <div className="banner warn">This file wasn't malware-scanned (no scanner configured). Open with care.</div>}
          {doc.rejectionReason && <div className="banner warn">Last reason: {doc.rejectionReason}</div>}
          {preview ? (
            preview.mime === "application/pdf"
              ? <iframe className="doc-frame" src={preview.url} title={doc.label} />
              : <img className="doc-img" src={preview.url} alt={doc.label} />
          ) : (
            doc.scanStatus !== "infected" && <div className="row"><button className="btn primary" onClick={view}>View file</button>{previewError && <span className="pill bad">{previewError}</span>}</div>
          )}
          <div className="row">
            {doc.status === "pending_review" && can("documents.verify") && <button className="btn" disabled={busy} onClick={() => act("start-review")}>Start review</button>}
            {["pending_review", "under_review"].includes(doc.status) && can("documents.verify") && <button className="btn primary" disabled={busy} onClick={() => act("verify")}>Verify</button>}
            {["pending_review", "under_review"].includes(doc.status) && can("documents.reject") && <button className="btn" disabled={busy} onClick={() => act("request-replacement")}>Request replacement</button>}
            {["pending_review", "under_review"].includes(doc.status) && can("documents.reject") && <button className="btn danger" disabled={busy} onClick={() => act("reject")}>Reject</button>}
            {doc.status === "verified" && can("documents.reject") && <button className="btn danger" disabled={busy} onClick={() => act("revoke")}>Revoke</button>}
            {data.canDownload && doc.scanStatus !== "infected" && <button className="btn" disabled={busy} onClick={download}>Download</button>}
            <button className="btn link" onClick={() => go(`users/${doc.userId}`)}>Open user</button>
          </div>
          <h3>History</h3>
          <ul className="timeline">
            {[...doc.history].reverse().map((h, i) => <li key={i}><Pill value={h.from} /> → <Pill value={h.to} /> <span className="small muted">{fmtDateTime(h.at)} · {h.byType}</span>{h.reason && <div className="small">{h.reason}</div>}</li>)}
          </ul>
          {data.versions.length > 1 && (
            <>
              <h3>All versions</h3>
              {data.versions.map((v) => <div key={v.id} className="small">v{v.version} · <Pill value={v.status} /> · {fmtDate(v.uploadedAt)}</div>)}
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
