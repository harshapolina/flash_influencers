import { useState } from "react";
import type { Creator } from "../../types";
import { Icon } from "../../lib/icons";

/** The creator's own card exactly as brands meet it in "Recommended creators" — same fields, same order.
 * Cover photos swipe; the profile photo sits on its own beside the name. */
export function BrandCardPreview({ creator, images, avatar, name }: { creator: Creator | null; images: string[]; avatar: string; name: string }) {
  const [slide, setSlide] = useState(0);
  const initial = (name || "C").slice(0, 1).toUpperCase();
  const place = [creator?.niche, creator?.city].filter(Boolean).join(" · ");
  return (
    <article className="cbp-card" aria-label="Your card as brands see it">
      <div className="cbp-media">
        {images.length ? (
          <div
            className="cbp-slides"
            onScroll={(e) => {
              const el = e.currentTarget;
              setSlide(Math.round(el.scrollLeft / el.clientWidth));
            }}
          >
            {images.map((src) => (
              <img key={src} src={src} alt="" draggable={false} />
            ))}
          </div>
        ) : (
          <span className="cbp-initial" aria-hidden="true">{initial}</span>
        )}
        {images.length > 1 && (
          <span className="cbp-dots" aria-hidden="true">
            {images.map((src, i) => (
              <i key={src} className={i === slide ? "on" : ""} />
            ))}
          </span>
        )}
        <span className="cbp-fit">
          <Icon name="sparkles" size={10} /> {creator?.match ?? 80}% fit
        </span>
        <span className="cbp-heart" aria-hidden="true">
          <Icon name="heart" size={16} />
        </span>
      </div>
      <div className="cbp-copy">
        <h3>
          {avatar && <img className="cbp-avatar" src={avatar} alt="" />}
          {name}
          <b aria-hidden="true">
            <Icon name="check" size={8} />
          </b>
        </h3>
        <p>{place || "Add your niche and city"}</p>
        <div className="cbp-metrics">
          <span>
            <strong>{creator?.followers || "—"}</strong>
            <small>Followers</small>
          </span>
          <span>
            <strong>{creator?.engagement || "—"}</strong>
            <small>Engagement</small>
          </span>
          <span>
            <strong>{creator?.views || "—"}</strong>
            <small>Avg. views</small>
          </span>
        </div>
        <footer>
          <span>
            From <b>{creator?.price || "—"}</b>
          </span>
          <i>View profile</i>
        </footer>
      </div>
    </article>
  );
}
