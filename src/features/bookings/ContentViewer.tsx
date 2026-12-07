import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "../../lib/icons";

type Embed = { kind: "frame" | "video"; src: string; source: string; icon: IconName; tall: boolean } | null;

/** Turns a shared link into something we can play inside the app (Instagram, YouTube, Drive or a video file). */
export function embedFor(link: string): Embed {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  const path = url.pathname;

  if (host.endsWith("instagram.com")) {
    const m = path.match(/^\/(?:[^/]+\/)?(reel|reels|p|tv)\/([\w-]+)/);
    if (m) return { kind: "frame", src: `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/embed/`, source: "Instagram", icon: "instagram", tall: true };
  }
  if (host === "youtu.be" || host.endsWith("youtube.com")) {
    const id =
      host === "youtu.be"
        ? path.slice(1).split("/")[0]
        : url.searchParams.get("v") || path.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
    if (id) return { kind: "frame", src: `https://www.youtube.com/embed/${id}?playsinline=1`, source: "YouTube", icon: "youtube", tall: /\/shorts\//.test(path) };
  }
  if (host === "drive.google.com") {
    const id = path.match(/\/file\/d\/([\w-]+)/)?.[1] || url.searchParams.get("id");
    if (id) return { kind: "frame", src: `https://drive.google.com/file/d/${id}/preview`, source: "Google Drive", icon: "link", tall: true };
  }
  if (/\.(mp4|mov|webm|m4v)$/i.test(path)) return { kind: "video", src: url.toString(), source: "Video", icon: "camera", tall: true };
  return null;
}

const sourceName = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
};

/** The delivered link as a tappable card. Tapping plays the content in the app when we can, otherwise opens the link. */
export function ContentLink({ link, from, title = "View content" }: { link: string; from: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const embed = embedFor(link);
  if (!embed)
    return (
      <a className="content-link" href={link} target="_blank" rel="noreferrer">
        <Icon name="link" size={14} /> <span>{link}</span>
        <em>Open</em>
      </a>
    );
  return (
    <>
      <button type="button" className="content-link content-link-play" onClick={() => setOpen(true)}>
        <span className="content-play" aria-hidden>
          <Icon name="arrow" size={13} />
        </span>
        <span>
          <b>{title}</b>
          <small>{embed.source} · {sourceName(link)}</small>
        </span>
        <em>Open</em>
      </button>
      {open && <ContentViewer link={link} embed={embed} from={from} onClose={() => setOpen(false)} />}
    </>
  );
}

function ContentViewer({ link, embed, from, onClose }: { link: string; embed: NonNullable<Embed>; from: string; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  return createPortal(
    <div className="cview-layer" role="dialog" aria-modal="true" aria-label={`Content from ${from}`} onClick={onClose}>
      <section className="cview" onClick={(e) => e.stopPropagation()}>
        <header className="cview-head">
          <span className="cview-src">
            <Icon name={embed.icon} size={15} />
          </span>
          <div>
            <small>CONTENT FROM {from.toUpperCase()}</small>
            <strong>{embed.source}</strong>
          </div>
          <button type="button" className="cview-close" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <div className={`cview-stage${embed.tall ? " tall" : ""}`}>
          {!loaded && <span className="cview-loading">Loading…</span>}
          {embed.kind === "video" ? (
            <video src={embed.src} controls playsInline onLoadedData={() => setLoaded(true)} />
          ) : (
            <iframe
              src={embed.src}
              title={`Content from ${from}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              onLoad={() => setLoaded(true)}
            />
          )}
        </div>
        <a className="cview-out" href={link} target="_blank" rel="noreferrer">
          <Icon name="link" size={13} /> Open in {embed.source === "Video" ? "browser" : embed.source}
        </a>
      </section>
    </div>,
    document.body,
  );
}
