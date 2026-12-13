import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, referenceObjectUrl } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { BookingDeliverable, BookingReference, DeliverableType, PaymentType } from "../../types";
import { DELIVERABLES, DURATION_CHOICES, PAYMENT_TYPES } from "./deliverables";
import { ContentLink } from "./ContentViewer";
import "./bookings.css";

/** Pick any number of deliverables, each with its own quantity. */
export function DeliverablePicker({
  value,
  onChange,
  priceOf,
  compact,
}: {
  value: BookingDeliverable[];
  onChange: (next: BookingDeliverable[]) => void;
  /** Optional price shown under each tile (for one of it). */
  priceOf?: (type: DeliverableType) => string;
  /** Icon tiles with one label each; how-many steppers sit in a short list under the grid. */
  compact?: boolean;
}) {
  const qty = (t: DeliverableType) => value.find((d) => d.type === t)?.qty || 0;
  const set = (t: DeliverableType, n: number) => {
    const rest = value.filter((d) => d.type !== t);
    const next = n > 0 ? [...rest, { type: t, qty: Math.min(20, n) }] : rest;
    onChange(DELIVERABLES.map((d) => next.find((x) => x.type === d.id)).filter((x): x is BookingDeliverable => Boolean(x)));
  };
  if (compact) {
    const picked = value.filter((v) => v.qty > 0);
    return (
      <>
        <div className="bf-deliv-tiles">
          {DELIVERABLES.map((d) => {
            const n = qty(d.id);
            return (
              <button key={d.id} type="button" className={n ? "on" : ""} aria-pressed={n > 0} onClick={() => set(d.id, n ? 0 : 1)}>
                <span aria-hidden>
                  <Icon name={d.icon} size={17} />
                  {n > 0 && (
                    <i>
                      <Icon name="check" size={10} />
                    </i>
                  )}
                </span>
                {d.label}
              </button>
            );
          })}
        </div>
        {picked.length > 0 && (
          <div className="bf-deliv-counts">
            {picked.map((p) => {
              const d = DELIVERABLES.find((x) => x.id === p.type)!;
              return (
                <div key={p.type}>
                  <span>{d.label}</span>
                  <div className="bf-qty" aria-label={`${d.label} quantity`}>
                    <button type="button" aria-label={`One less ${d.label}`} onClick={() => set(d.id, p.qty - 1)}>
                      −
                    </button>
                    <b>{p.qty}</b>
                    <button type="button" aria-label={`One more ${d.label}`} onClick={() => set(d.id, p.qty + 1)}>
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  }
  return (
    <div className="bf-deliv-grid">
      {DELIVERABLES.map((d) => {
        const n = qty(d.id);
        return (
          <div key={d.id} className={`bf-deliv${n ? " on" : ""}`}>
            <button type="button" className="bf-deliv-main" aria-pressed={n > 0} onClick={() => set(d.id, n ? 0 : 1)}>
              <span className="bf-deliv-icon" aria-hidden>
                <Icon name={n ? "check" : d.icon} size={14} />
              </span>
              <strong>{d.label}</strong>
              <small>{priceOf ? priceOf(d.id) : d.hint}</small>
            </button>
            {n > 0 && (
              <div className="bf-qty" aria-label={`${d.label} quantity`}>
                <button type="button" aria-label={`One less ${d.label}`} onClick={() => set(d.id, n - 1)}>
                  −
                </button>
                <b>{n}</b>
                <button type="button" aria-label={`One more ${d.label}`} onClick={() => set(d.id, n + 1)}>
                  +
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** 30 min … full day, or a custom number of hours. */
export function DurationPicker({ value, onChange }: { value: number; onChange: (mins: number) => void }) {
  const preset = DURATION_CHOICES.some((d) => d.mins === value);
  const [custom, setCustom] = useState(!preset);
  const [hours, setHours] = useState(preset ? "" : String(Math.round((value / 60) * 2) / 2));
  return (
    <div className="bk2-chips">
      {DURATION_CHOICES.map((d) => (
        <button
          type="button"
          key={d.mins}
          className={!custom && value === d.mins ? "on" : ""}
          onClick={() => {
            setCustom(false);
            onChange(d.mins);
          }}
        >
          {d.label}
        </button>
      ))}
      <label className={`bk2-time-custom${custom ? " on" : ""}`}>
        <input
          inputMode="decimal"
          placeholder="Custom"
          aria-label="Custom duration in hours"
          value={hours}
          onFocus={() => setCustom(true)}
          onChange={(e) => {
            const text = e.target.value.replace(/[^\d.]/g, "").slice(0, 4);
            setHours(text);
            setCustom(true);
            const h = Number(text);
            if (h > 0) onChange(Math.min(720, Math.max(15, Math.round(h * 60))));
          }}
        />
        {custom ? "hrs" : ""}
      </label>
    </div>
  );
}

export function PaymentTypePicker({
  value,
  onChange,
  barter,
  onBarter,
}: {
  value: PaymentType;
  onChange: (p: PaymentType) => void;
  barter: string;
  onBarter: (text: string) => void;
}) {
  return (
    <>
      <div className="bf-seg3" role="radiogroup" aria-label="Payment type">
        {PAYMENT_TYPES.map((p) => (
          <button type="button" role="radio" aria-checked={value === p.id} key={p.id} className={value === p.id ? "on" : ""} onClick={() => onChange(p.id)}>
            <strong>{p.label}</strong>
            <small>{p.hint}</small>
          </button>
        ))}
      </div>
      {value !== "paid" && (
        <label className="bf-input">
          <span>What are you offering in barter?</span>
          <input
            maxLength={200}
            value={barter}
            onChange={(e) => onBarter(e.target.value)}
            placeholder="e.g. Skincare kit worth ₹3,000 + free dinner for two"
          />
        </label>
      )}
    </>
  );
}

const MAX_REFS = 10;

/** Reference links and uploaded images / videos. */
export function ReferencesField({ value, onChange }: { value: BookingReference[]; onChange: (next: BookingReference[]) => void }) {
  const [link, setLink] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const full = value.length >= MAX_REFS;

  const addLink = () => {
    const raw = link.trim();
    if (!raw) return;
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      new URL(url);
    } catch {
      setError("That doesn't look like a link");
      return;
    }
    setError("");
    onChange([...value, { kind: "link", url }]);
    setLink("");
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError("");
    const added: BookingReference[] = [];
    try {
      for (const file of Array.from(files).slice(0, MAX_REFS - value.length)) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is over 25 MB`);
        const { file: saved } = await api.uploadReference(file);
        added.push({ kind: saved.kind, fileId: saved.id, name: saved.name });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      if (added.length) onChange([...value, ...added]);
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="bf-refs">
      <div className="bf-ref-add">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addLink();
            }
          }}
          placeholder="Paste a reference link"
          inputMode="url"
          disabled={full}
        />
        <button type="button" onClick={addLink} disabled={!link.trim() || full}>
          Add
        </button>
      </div>
      <button type="button" className="bf-ref-upload" onClick={() => fileRef.current?.click()} disabled={uploading || full}>
        <Icon name={uploading ? "clock" : "camera"} size={14} />
        {uploading ? "Uploading…" : "Upload images or videos"}
        <small>JPG, PNG, MP4 · up to 25 MB</small>
      </button>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" multiple hidden onChange={(e) => void upload(e.target.files)} />
      {error && <p className="bf-error">{error}</p>}
      {value.length > 0 && (
        <ul className="bf-ref-list">
          {value.map((r, i) => (
            <li key={`${r.fileId || r.url}-${i}`}>
              <Icon name={r.kind === "link" ? "link" : "camera"} size={13} />
              <span>{r.kind === "link" ? r.url : r.name || (r.kind === "video" ? "Video" : "Image")}</span>
              <button type="button" aria-label="Remove reference" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A brand's references as the creator sees them: links open, files play in the app. */
export function ReferenceList({ refs, from }: { refs: BookingReference[]; from: string }) {
  const [open, setOpen] = useState<BookingReference | null>(null);
  if (!refs.length) return null;
  return (
    <div className="bf-ref-view">
      {refs.map((r, i) =>
        r.kind === "link" && r.url ? (
          <ContentLink key={i} link={r.url} from={from} title="Reference" />
        ) : (
          <button type="button" key={i} className="content-link content-link-play" onClick={() => setOpen(r)}>
            <span className="content-play" aria-hidden>
              <Icon name={r.kind === "video" ? "arrow" : "camera"} size={13} />
            </span>
            <span>
              <b>{r.kind === "video" ? "Reference video" : "Reference image"}</b>
              <small>{r.name || "From the brand"}</small>
            </span>
            <em>Open</em>
          </button>
        ),
      )}
      {open?.fileId && <FileViewer file={open} from={from} onClose={() => setOpen(null)} />}
    </div>
  );
}

function FileViewer({ file, from, onClose }: { file: BookingReference; from: string; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    let made = "";
    referenceObjectUrl(file.fileId!)
      .then((u) => {
        made = u;
        if (live) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load file"));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file.fileId]);
  return createPortal(
    <div className="cview-layer" role="dialog" aria-modal="true" aria-label={`Reference from ${from}`} onClick={onClose}>
      <section className="cview" onClick={(e) => e.stopPropagation()}>
        <header className="cview-head">
          <span className="cview-src">
            <Icon name="camera" size={15} />
          </span>
          <div>
            <small>REFERENCE FROM {from.toUpperCase()}</small>
            <strong>{file.name || (file.kind === "video" ? "Video" : "Image")}</strong>
          </div>
          <button type="button" className="cview-close" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <div className={`cview-stage${file.kind === "video" ? " tall" : ""}`}>
          {!url && <span className="cview-loading">{error || "Loading…"}</span>}
          {url && file.kind === "video" && <video src={url} controls playsInline />}
          {url && file.kind === "image" && <img src={url} alt={file.name || "Reference"} className="bf-ref-img" />}
        </div>
      </section>
    </div>,
    document.body,
  );
}
