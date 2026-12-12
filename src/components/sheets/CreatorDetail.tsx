import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, type TrackRecord } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { StatusBar } from "../ui/StatusBar";
import type { Creator } from "../../types";
import "./creatorDetailRecord.css";

export function CreatorDetail({
  creator,
  liked,
  saved = false,
  onLike,
  onSave,
  onClose,
  onBook,
  preview = false,
}: {
  creator: Creator;
  liked: boolean;
  saved?: boolean;
  onLike: () => void;
  onSave?: () => void;
  onClose: () => void;
  onBook: () => void;
  /** The creator looking at their own profile the way brands see it: no like / save / book. */
  preview?: boolean;
}) {
  useOrbitOverlay();
  const [showAllWork, setShowAllWork] = useState(false);
  const [record, setRecord] = useState<TrackRecord | null>(null);
  const [slide, setSlide] = useState(0);
  const photos = creator.coverImages?.length ? creator.coverImages : [creator.image];
  useEffect(() => {
    let live = true;
    api.creatorTrackRecord(creator.id).then((r) => live && setRecord(r.trackRecord)).catch(() => {});
    return () => {
      live = false;
    };
  }, [creator.id]);
  const firstName = creator.name.split(" ")[0] || creator.name;
  const promotions = record?.pastPromotions || [];
  const packages = [
    { key: "reel", icon: "camera", tint: "", title: "Instagram Reel", detail: "1 Reel · 1 revision", price: creator.minPrice || creator.priceValue },
    { key: "story", icon: "sparkles", tint: "purple", title: "Stories", detail: "Story set · same day", price: creator.storyPrice },
    { key: "ugc", icon: "trending", tint: "", title: "UGC video", detail: "For your ads · usage rights", price: creator.ugcPrice },
  ].filter((p) => typeof p.price === "number" && p.price > 0);
  // Never rounds a price up: one decimal of thousands when exact, otherwise the full amount.
  const inr = (n: number) =>
    n < 1000 ? `₹${n}` : Number.isInteger(n / 100) ? `₹${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : `₹${n.toLocaleString("en-IN")}`;
  return createPortal(
    <div className="detail-layer">
      <div className="detail-screen">
        <div className="detail-photo">
          <div
            className="detail-slides"
            onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          >
            {photos.map((src, i) => (
              <img key={src} src={src} alt={i === 0 ? creator.name : ""} draggable={false} />
            ))}
          </div>
          {photos.length > 1 && (
            <span className="detail-dots" aria-hidden="true">
              {photos.map((src, i) => (
                <i key={src} className={i === slide ? "on" : ""} />
              ))}
            </span>
          )}
          <div className="detail-gradient" />
          <StatusBar />
          <button className="detail-back" type="button" onClick={onClose} aria-label="Back">
            <Icon name="back" size={18} />
            <span>Back</span>
          </button>
          {preview && <span className="detail-preview-tag">Preview · how brands see you</span>}
          <div className="detail-top-actions" hidden={preview}>
            <button
              type="button"
              className={`detail-like ${liked ? "active" : ""}`}
              onClick={onLike}
              aria-label={liked ? "Unlike" : "Like"}
            >
              <Icon name="heart" fill={liked} />
            </button>
            {onSave && (
              <button
                type="button"
                className={`detail-save ${saved ? "active" : ""}`}
                onClick={onSave}
                aria-label={saved ? "Unsave" : "Save"}
              >
                <Icon name="bookmark" fill={saved} />
              </button>
            )}
          </div>
          <div className="detail-name">
            <span>
              <Icon name="sparkles" size={11} />
              {creator.match}% BRAND MATCH
            </span>
            <h1>
              {creator.avatar && <img className="detail-avatar" src={creator.avatar} alt="" />}
              {creator.name}
              <b>
                <Icon name="check" size={9} />
              </b>
            </h1>
            <p>
              {creator.handle} · <Icon name="pin" size={12} />
              {creator.city}
            </p>
          </div>
        </div>
        <div className="detail-body">
          <div className="detail-stats">
            <div>
              <strong>{creator.followers}</strong>
              <span>Followers</span>
            </div>
            <div>
              <strong>{creator.engagement}</strong>
              <span>Engagement</span>
            </div>
            <div>
              <strong>{creator.views}</strong>
              <span>Avg. views</span>
            </div>
            <div>
              <strong>{record ? record.shootsDone : "—"}</strong>
              <span>Shoots done</span>
            </div>
          </div>
          <div className="trust-line">
            {creator.socialVerified !== false && (
              <span>
                <Icon name="instagram" size={15} /> Social connected
              </span>
            )}
            {record && record.brandsWorkedWith > 0 && (
              <span>
                <Icon name="briefcase" size={15} /> {record.brandsWorkedWith} {record.brandsWorkedWith === 1 ? "brand" : "brands"}
              </span>
            )}
            {creator.available && (
              <span>
                <i /> Available
              </span>
            )}
          </div>
          <h3>Why {firstName} fits your brand</h3>
          <div className="ai-note">
            <Icon name="sparkles" />
            <p>
              Strong audience overlap with urban women 18–34 and <strong>2.1× higher</strong>{" "}
              engagement than your category average.
              <small>AI insight · Results are estimates</small>
            </p>
          </div>
          {record && record.brands.length > 0 && (
            <>
              <h3>Brands worked with</h3>
              <div className="detail-brands">
                {record.brands.map((b) => (
                  <span key={b.name}>
                    {b.image ? <img src={b.image} alt="" /> : <b aria-hidden="true">{b.name.slice(0, 1).toUpperCase()}</b>}
                    {b.name}
                    {b.shoots > 1 && <small>×{b.shoots}</small>}
                  </span>
                ))}
              </div>
            </>
          )}
          <div className="detail-title">
            <h3>Past promotions</h3>
            {promotions.length > 3 && (
              <button onClick={() => setShowAllWork((current) => !current)}>{showAllWork ? "Show less" : "View all"}</button>
            )}
          </div>
          {promotions.length === 0 ? (
            <p className="detail-empty">{record ? "No completed shoots on Orbitly yet." : "Loading…"}</p>
          ) : (
            <div className="detail-promos">
              {(showAllWork ? promotions : promotions.slice(0, 3)).map((p) => (
                <div key={p.id}>
                  <span className="detail-promo-icon" aria-hidden="true">
                    {p.brandImage ? <img src={p.brandImage} alt="" /> : p.brand.slice(0, 1).toUpperCase()}
                  </span>
                  <p>
                    <strong>{p.deliverable}</strong>
                    <small>
                      {p.brand}
                      {p.date ? ` · ${p.date.length > 12 ? new Date(p.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : p.date}` : ""}
                    </small>
                  </p>
                  <em>Done</em>
                </div>
              ))}
            </div>
          )}
          {packages.length > 0 && <h3>Packages</h3>}
          {packages.map((p) => (
            <div className="package-row" key={p.key}>
              <div>
                <span className={`package-icon ${p.tint}`}>
                  <Icon name={p.icon as "camera"} />
                </span>
                <p>
                  <strong>{p.title}</strong>
                  <small>{p.detail}</small>
                </p>
              </div>
              <b>{inr(p.price as number)}</b>
            </div>
          ))}
        </div>
        <div className="detail-action">
          <div>
            <small>STARTING FROM</small>
            <strong>
              {creator.price}
              <span> / reel</span>
            </strong>
          </div>
          <button onClick={onBook} disabled={preview}>
            {preview ? "Brands book here" : "Book creator"} <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
