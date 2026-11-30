import { useState } from "react";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../ui/StatusBar";
import type { Creator } from "../../types";

export function CreatorDetail({
  creator,
  liked,
  onLike,
  onClose,
  onBook,
}: {
  creator: Creator;
  liked: boolean;
  onLike: () => void;
  onClose: () => void;
  onBook: () => void;
}) {
  const [showAllWork, setShowAllWork] = useState(false);
  const thumbs = creator.socialSummary?.recentThumbnails?.filter(Boolean) || [];
  const portfolio = thumbs.length
    ? showAllWork
      ? thumbs
      : thumbs.slice(0, 3)
    : [];
  const matchLabel =
    creator.match != null ? `${creator.match}% BRAND MATCH` : "MATCH N/A";

  return (
    <div className="detail-layer">
      <div className="detail-screen">
        <div className="detail-photo">
          <img src={creator.image} alt={creator.name} />
          <div className="detail-gradient" />
          <StatusBar />
          <button className="detail-back" onClick={onClose}>
            ‹
          </button>
          <button className={`detail-like ${liked ? "active" : ""}`} onClick={onLike}>
            <Icon name="heart" fill={liked} />
          </button>
          <div className="detail-name">
            <span>
              <Icon name="sparkles" size={11} />
              {matchLabel}
            </span>
            <h1>
              {creator.name}
              {creator.socialVerified ? (
                <b>
                  <Icon name="check" size={9} />
                </b>
              ) : null}
            </h1>
            <p>
              {creator.handle} · <Icon name="pin" size={12} />
              {creator.operatingArea || creator.city}
            </p>
          </div>
        </div>
        <div className="detail-body">
          <div className="detail-stats">
            <div>
              <strong>{creator.followers || "N/A"}</strong>
              <span>Followers</span>
            </div>
            <div>
              <strong>{creator.engagement || "N/A"}</strong>
              <span>Engagement</span>
            </div>
            <div>
              <strong>{creator.views || "N/A"}</strong>
              <span>Avg. views</span>
            </div>
            <div>
              <strong>{creator.socialVerified ? "Live" : "—"}</strong>
              <span>
                <Icon name="star" fill size={10} /> Social
              </span>
            </div>
          </div>
          <div className="trust-line">
            <span>
              <Icon name="shield" size={15} />{" "}
              {creator.socialVerified ? "Social verified" : "Social not verified"}
            </span>
            <span>
              <Icon name="instagram" size={15} />{" "}
              {creator.socialSummary?.connectionStatus === "verified" ||
              creator.socialSummary?.connectionStatus === "connected"
                ? "Connected"
                : "Manual / none"}
            </span>
            <span>
              <i /> {creator.available ? "Available" : "Unavailable"}
            </span>
          </div>
          <h3>Why {creator.name.split(" ")[0]} fits your brand</h3>
          <div className="ai-note">
            <Icon name="sparkles" />
            <p>
              Compatibility uses Orbitly niche, budget and verification signals
              {creator.match != null ? (
                <>
                  {" "}
                  — current fit <strong>{creator.match}%</strong>
                </>
              ) : (
                <> — not enough signal for a score yet</>
              )}
              .
              <small>
                Not a campaign success probability
                {creator.socialSummary?.lastSyncedAt
                  ? ` · Social synced ${new Date(creator.socialSummary.lastSyncedAt).toLocaleDateString()}`
                  : ""}
              </small>
            </p>
          </div>
          <div className="detail-title">
            <h3>Recent work</h3>
            {portfolio.length > 3 ? (
              <button onClick={() => setShowAllWork((current) => !current)}>
                {showAllWork ? "Show less" : "View all"}
              </button>
            ) : null}
          </div>
          <div className="work-grid">
            {portfolio.length ? (
              portfolio.map((src, index) => (
                <img key={`${src}-${index}`} src={src} alt="Recent social post" />
              ))
            ) : (
              <p className="maps-picker-hint">No connected social media samples yet.</p>
            )}
          </div>
          <h3>Popular packages</h3>
          <div className="package-row">
            <div>
              <span className="package-icon">
                <Icon name="camera" />
              </span>
              <p>
                <strong>Launch moment</strong>
                <small>1 Reel + 3 Stories · 1 revision</small>
              </p>
            </div>
            <b>{creator.price}</b>
          </div>
          <div className="package-row">
            <div>
              <span className="package-icon purple">
                <Icon name="sparkles" />
              </span>
              <p>
                <strong>Brand story</strong>
                <small>2 Reels + 5 Stories · 2 revisions</small>
              </p>
            </div>
            <b>₹{Math.round(creator.priceValue * 1.5).toLocaleString("en-IN")}</b>
          </div>
        </div>
        <div className="detail-action">
          <div>
            <small>STARTING FROM</small>
            <strong>
              {creator.price}
              <span> / reel</span>
            </strong>
          </div>
          <button onClick={onBook}>
            Book creator <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
