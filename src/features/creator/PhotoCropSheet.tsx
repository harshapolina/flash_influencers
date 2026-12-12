import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons";

/** "square": profile photo (shown as a circle), 1080×1080. "portrait": cover photo (brand card, 4:5), 1080×1350. */
export type CropShape = "square" | "portrait";
const SHAPES = {
  square: { FRAME_W: 300, FRAME_H: 300, OUT_W: 1080, OUT_H: 1080 },
  portrait: { FRAME_W: 280, FRAME_H: 350, OUT_W: 1080, OUT_H: 1350 },
} as const;

type View = { x: number; y: number; zoom: number; rotate: 0 | 90 | 180 | 270 };

/**
 * Crop before upload: drag to move, pinch / slider / wheel to zoom, rotate in quarter turns.
 * Shows the result as a circle (profile) and as the brand card at the same time.
 */
export function PhotoCropSheet({
  file,
  shape = "portrait",
  onCancel,
  onDone,
}: {
  file: File;
  shape?: CropShape;
  onCancel: () => void;
  onDone: (cropped: File) => void;
}) {
  const { FRAME_W, FRAME_H, OUT_W, OUT_H } = SHAPES[shape];
  const [url, setUrl] = useState("");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1, rotate: 0 });
  const [busy, setBusy] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setUrl(objectUrl);
      setImg(image);
    };
    image.src = objectUrl;
    return () => {
      image.onload = null;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // Size of the image at zoom 1: just covers the frame (accounting for rotation).
  const turned = view.rotate % 180 !== 0;
  const natW = img ? (turned ? img.naturalHeight : img.naturalWidth) : 1;
  const natH = img ? (turned ? img.naturalWidth : img.naturalHeight) : 1;
  const cover = Math.max(FRAME_W / natW, FRAME_H / natH);
  const dispW = natW * cover * view.zoom;
  const dispH = natH * cover * view.zoom;

  const clamp = (v: View): View => {
    const w = natW * cover * v.zoom;
    const h = natH * cover * v.zoom;
    const maxX = Math.max(0, (w - FRAME_W) / 2);
    const maxY = Math.max(0, (h - FRAME_H) / 2);
    return { ...v, x: Math.min(maxX, Math.max(-maxX, v.x)), y: Math.min(maxY, Math.max(-maxY, v.y)) };
  };
  const update = (patch: Partial<View>) => setView((v) => clamp({ ...v, ...patch }));

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      update({ zoom: Math.min(4, Math.max(1, (pinch.current.zoom * dist) / pinch.current.dist)) });
      return;
    }
    if (pointers.current.size === 1) setView((v) => clamp({ ...v, x: v.x + next.x - prev.x, y: v.y + next.y - prev.y }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onWheel = (e: React.WheelEvent) => update({ zoom: Math.min(4, Math.max(1, view.zoom - e.deltaY * 0.002)) });

  const save = async () => {
    if (!img) return;
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = OUT_W;
    canvas.height = OUT_H;
    const ctx = canvas.getContext("2d")!;
    const k = OUT_W / FRAME_W;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, OUT_W, OUT_H);
    ctx.translate(OUT_W / 2 + view.x * k, OUT_H / 2 + view.y * k);
    ctx.rotate((view.rotate * Math.PI) / 180);
    const w = img.naturalWidth * cover * view.zoom * k;
    const h = img.naturalHeight * cover * view.zoom * k;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    setBusy(false);
    if (blob) onDone(new File([blob], "profile.jpg", { type: "image/jpeg" }));
  };

  const imgStyle: React.CSSProperties = {
    width: (turned ? dispH : dispW) + "px",
    height: (turned ? dispW : dispH) + "px",
    transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) rotate(${view.rotate}deg)`,
  };
  const thumb = (scale: number): React.CSSProperties => ({
    ...imgStyle,
    transform: `translate(-50%, -50%) translate(${view.x * scale}px, ${view.y * scale}px) rotate(${view.rotate}deg)`,
    width: (turned ? dispH : dispW) * scale + "px",
    height: (turned ? dispW : dispH) * scale + "px",
  });

  return createPortal(
    <div className="pcrop-layer" role="dialog" aria-modal="true" aria-label="Crop your photo">
      <header className="pcrop-bar">
        <strong>{shape === "square" ? "Profile photo" : "Cover photo"}</strong>
      </header>

      <div
        className="pcrop-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <div className={`pcrop-frame ${shape}`} style={{ width: FRAME_W, height: FRAME_H }}>
          {img && <img src={url} alt="" draggable={false} style={imgStyle} />}
          <i className="pcrop-grid" aria-hidden="true" />
        </div>
      </div>

      <div className="pcrop-tools">
        <Icon name="search" size={15} />
        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={view.zoom}
          aria-label="Zoom"
          onChange={(e) => update({ zoom: Number(e.target.value) })}
        />
        <button
          type="button"
          aria-label="Rotate"
          onClick={() => setView((v) => clamp({ ...v, x: 0, y: 0, rotate: (((v.rotate + 90) % 360) as View["rotate"]) }))}
        >
          ↻
        </button>
      </div>

      <div className="pcrop-previews" aria-label="Preview">
        {shape === "square" ? (
          <>
            <figure>
              <span className="pcrop-thumb circle">{img && <img src={url} alt="" style={thumb(64 / FRAME_W)} />}</span>
              <figcaption>Profile</figcaption>
            </figure>
            <figure>
              <span className="pcrop-thumb circle small">{img && <img src={url} alt="" style={thumb(38 / FRAME_W)} />}</span>
              <figcaption>Chats</figcaption>
            </figure>
          </>
        ) : (
          <figure>
            <span className="pcrop-thumb card">{img && <img src={url} alt="" style={thumb(72 / FRAME_W)} />}</span>
            <figcaption>Brand card</figcaption>
          </figure>
        )}
      </div>
      <p className="pcrop-hint">Drag to move · pinch or slide to zoom</p>
      <footer className="pcrop-actions">
        <button type="button" className="pcrop-cancel" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="pcrop-done" onClick={() => void save()} disabled={!img || busy}>
          {busy ? "Saving…" : "Use photo"}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
