import { useCallback, useEffect, useRef, useState } from "react";
import { api, type AccountRequirement, type AccountStatusInfo } from "../../lib/api";
import { Icon } from "../../lib/icons";
import "./visibilityCard.css";

const NEEDS_FILE = ["missing", "rejected", "replacement_required", "expired", "revoked"];

const stateText = (r: AccountRequirement, info: AccountStatusInfo) => {
  if (r.kind === "document") {
    const doc = info.documents.find((d) => d.type === r.documentType);
    if (r.state === "pending_review") return "Uploaded · waiting for Orbitly to review";
    if (r.state === "rejected") return doc?.rejectionReason ? `Not accepted: ${doc.rejectionReason}` : "Not accepted · upload a new one";
    if (r.state === "expired") return "Expired · upload a new one";
    return "Not uploaded yet";
  }
  if (r.kind === "social") return "Connect Instagram or YouTube from your Profile";
  if (r.kind === "email") return "Verify your email from your Profile";
  return r.description || "Still to do";
};

/**
 * Approved creators who are still missing a mandatory check (e.g. a reviewed profile photo) don't
 * appear in brand search, instant or scheduled. This tells them exactly why and lets them fix it here.
 */
export function VisibilityCard() {
  const [info, setInfo] = useState<AccountStatusInfo | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<AccountRequirement | null>(null);

  const load = useCallback(async () => {
    try {
      setInfo(await api.accountStatus());
    } catch {
      /* keep the last state */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => window.clearInterval(t);
  }, [load]);

  if (!info || info.accountStatus !== "active" || info.applicationStatus !== "approved") return null;
  const unmet = info.requirements.filter((r) => r.mandatory && !r.satisfied);
  if (!unmet.length) return null;
  const waitingOnly = unmet.every((r) => r.state === "pending_review");
  // Existing accounts stay visible while a new document is just not uploaded yet: a reminder, not a warning.
  const visible = info.capabilities.includes("creator.discoverable");

  const upload = async (file: File) => {
    const req = target.current;
    if (!req?.documentType) return;
    if (file.size > 8 * 1024 * 1024) return setMsg("That photo is over 8 MB.");
    setBusy(req.key);
    setMsg("");
    try {
      await api.uploadDocument(req.documentType, file);
      setMsg("Uploaded. You'll show up to brands as soon as it's approved.");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Upload failed. Try again.");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <section className={`vis-card ${waitingOnly || visible ? "waiting" : ""}`} aria-live="polite">
      <header>
        <span className="vis-icon" aria-hidden="true">
          <Icon name={waitingOnly ? "clock" : "shield"} size={18} />
        </span>
        <div>
          <strong>{waitingOnly ? "Almost there" : visible ? "Complete your profile" : "Brands can't find you yet"}</strong>
          <small>
            {visible && !waitingOnly
              ? "Brands can already find you. Add this so your profile stays verified."
              : waitingOnly
              ? "We're reviewing what you sent. You'll appear in Instant and Schedule once it's approved."
              : `Finish ${unmet.length === 1 ? "this step" : "these steps"} to appear in Instant and Schedule searches.`}
          </small>
        </div>
      </header>
      <ul>
        {unmet.map((r) => {
          const canUpload = r.kind === "document" && NEEDS_FILE.includes(r.state);
          return (
            <li key={r.key} className={r.state === "pending_review" ? "pending" : ""}>
              <div>
                <b>{r.label}</b>
                <span>{stateText(r, info)}</span>
              </div>
              {canUpload && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    target.current = r;
                    fileRef.current?.click();
                  }}
                >
                  {busy === r.key ? "Uploading…" : r.state === "missing" ? "Upload" : "Re-upload"}
                </button>
              )}
              {r.state === "pending_review" && <em>In review</em>}
            </li>
          );
        })}
      </ul>
      {msg && <p className="vis-msg">{msg}</p>}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
      />
    </section>
  );
}
