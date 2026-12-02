import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";
import type { AppFlow, Creator, ExploreFilters } from "../../types";

const PILLS = ["For you", "Fashion", "UGC", "Nearby", "Available now"] as const;

const SORT_OPTIONS: Array<{ id: ExploreFilters["sort"]; label: string }> = [
  { id: "match", label: "Best match" },
  { id: "followers", label: "Most followers" },
  { id: "price", label: "Price low–high" },
];

function activeFilterCount(filters: ExploreFilters) {
  let count = 0;
  if (filters.category !== "all") count += 1;
  if (filters.city && filters.city !== "All") count += 1;
  if (filters.availableOnly) count += 1;
  if (filters.minFollowers > 0 || filters.maxFollowers < 10_000_000) count += 1;
  return count;
}

export function ExploreScreen({
  creators: list,
  query,
  setQuery,
  liked,
  saved,
  onLike,
  onSave,
  onCreator,
  onFilter,
  onOpen,
}: {
  creators: Creator[];
  query: string;
  setQuery: (s: string) => void;
  liked?: number[];
  saved?: number[];
  onLike?: (id: number) => void;
  onSave?: (id: number) => void;
  onCreator: (c: Creator) => void;
  onFilter: () => void;
  onOpen?: (flow: AppFlow) => void;
  onOpenFlow?: (flow: AppFlow) => void;
}) {
  const { state, setFilters, refreshCreators } = useAppStore();
  const likedIds = liked || state.likedIds;
  const savedIds = saved || state.savedIds;
  const like = onLike || (() => {});
  const save = onSave || (() => {});
  const [sortOpen, setSortOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [localPill, setLocalPill] = useState<string>(state.filters.niche || "For you");
  const [collection, setCollection] = useState<"all" | "liked" | "saved">(
    state.filters.savedOnly ? "saved" : "all",
  );

  const sort = state.filters.sort || "match";
  const sortLabel = SORT_OPTIONS.find((item) => item.id === sort)?.label || "Best match";
  const filterCount = activeFilterCount(state.filters);

  // Reload full catalog when opening Explore so Instant filters from Home don't stick.
  useEffect(() => {
    const patch: Partial<ExploreFilters> = {
      availableOnly: localPill === "Available now",
      niche: localPill || "For you",
      bookingMode: localPill === "Available now" ? "instant" : undefined,
      freeOnDate: undefined,
      savedOnly: collection === "saved",
    };
    setFilters(patch);
    void refreshCreators(query, patch);
    // intentionally on mount / pill collection changes handled elsewhere
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleList = useMemo(() => {
    if (collection === "liked") return list.filter((c) => likedIds.includes(c.id));
    if (collection === "saved") return list.filter((c) => savedIds.includes(c.id));
    return list;
  }, [list, collection, likedIds, savedIds]);

  const applyPill = (next: string) => {
    setLocalPill(next);
    setCollection("all");
    const patch: Partial<ExploreFilters> = {
      niche: next,
      availableOnly: next === "Available now",
      savedOnly: false,
    };
    if (next === "UGC") patch.category = "ugc";
    else if (state.filters.category === "ugc") patch.category = "all";
    setFilters(patch);
    void refreshCreators(query, patch);
  };

  const applySort = (next: ExploreFilters["sort"]) => {
    setFilters({ sort: next });
    setSortOpen(false);
    void refreshCreators(query, { sort: next });
  };

  const showLiked = () => {
    const next = collection === "liked" ? "all" : "liked";
    setCollection(next);
    if (state.filters.savedOnly) {
      setFilters({ savedOnly: false });
      void refreshCreators(query, { savedOnly: false });
    }
  };

  const showSaved = () => {
    const next = collection === "saved" ? "all" : "saved";
    setCollection(next);
    setFilters({ savedOnly: next === "saved" });
    void refreshCreators(query, { savedOnly: next === "saved" });
  };

  const resultLabel = useMemo(() => {
    if (!visibleList.length) {
      if (collection === "liked") return "No liked creators";
      if (collection === "saved") return "No saved creators";
      return "No creators";
    }
    if (collection === "liked") return `${visibleList.length} liked`;
    if (collection === "saved") return `${visibleList.length} saved`;
    return `${visibleList.length} creator${visibleList.length === 1 ? "" : "s"}`;
  }, [visibleList.length, collection]);

  return (
    <div className="screen explore-screen">
      <StatusBar />
      <header className="explore-head">
        <div>
          <small>CREATOR MARKETPLACE</small>
          <h1>
            Discover <em>talent.</em>
          </h1>
        </div>
        <div className="explore-head-actions">
          <button
            type="button"
            className={`round-button ${collection === "liked" ? "active like" : ""}`}
            onClick={showLiked}
            aria-label={collection === "liked" ? "Show all creators" : "Show liked creators"}
          >
            <Icon name="heart" size={18} fill={collection === "liked"} />
          </button>
          <button
            type="button"
            className={`round-button ${collection === "saved" ? "active" : ""}`}
            onClick={showSaved}
            aria-label={collection === "saved" ? "Show all creators" : "Show saved creators"}
          >
            <Icon name="bookmark" size={19} fill={collection === "saved"} />
          </button>
        </div>
      </header>

      <div className="mobile-search explore-search">
        <Icon name="search" size={19} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search creators or niches"
        />
        <button type="button" onClick={onFilter} aria-label="Open filters">
          <Icon name="filter" size={18} />
          {filterCount > 0 && <i>{filterCount}</i>}
        </button>
      </div>

      <div className="pills explore-pills">
        {PILLS.map((item) => (
          <button
            type="button"
            className={localPill === item ? "active" : ""}
            onClick={() => applyPill(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="result-line explore-result-line">
        <span>{resultLabel}</span>
        <div className={`sort-dropdown ${sortOpen ? "is-open" : ""}`}>
          <button
            type="button"
            className="sort-dropdown-trigger"
            aria-haspopup="listbox"
            aria-expanded={sortOpen}
            onClick={() => setSortOpen((v) => !v)}
          >
            <span>{sortLabel}</span>
            <Icon name="chevron" size={12} />
          </button>
          {sortOpen && (
            <div className="sort-dropdown-menu" role="listbox">
              {SORT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={sort === option.id}
                  className={sort === option.id ? "active" : ""}
                  onClick={() => applySort(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="explore-grid">
        {visibleList.map((c) => {
          const isLiked = likedIds.includes(c.id);
          const isSaved = savedIds.includes(c.id);
          return (
            <article className="explore-card" key={c.id}>
              <div className="explore-image" onClick={() => onCreator(c)}>
                <img src={c.image} alt={c.name} />
                <span className="match-pill">
                  <Icon name="sparkles" size={10} />
                  {c.match}%
                </span>
                <div className="explore-card-actions">
                  <button
                    type="button"
                    className={isLiked ? "active like" : "like"}
                    disabled={busyId === c.id}
                    aria-label={isLiked ? "Unlike creator" : "Like creator"}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBusyId(c.id);
                      Promise.resolve(like(c.id)).finally(() => setBusyId(null));
                    }}
                  >
                    <Icon name="heart" size={15} fill={isLiked} />
                  </button>
                  <button
                    type="button"
                    className={isSaved ? "active save" : "save"}
                    disabled={busyId === c.id}
                    aria-label={isSaved ? "Unsave creator" : "Save creator"}
                    onClick={(e) => {
                      e.stopPropagation();
                      setBusyId(c.id);
                      Promise.resolve(save(c.id)).finally(() => setBusyId(null));
                    }}
                  >
                    <Icon name="bookmark" size={15} fill={isSaved} />
                  </button>
                </div>
                {c.available && (
                  <small>
                    <i />
                    Available now
                  </small>
                )}
              </div>
              <div className="explore-info" onClick={() => onCreator(c)}>
                <h3>
                  <span>{c.name}</span>
                  <b>
                    <Icon name="check" size={8} />
                  </b>
                </h3>
                <p>
                  <Icon name="pin" size={11} />
                  <span>
                    {c.city} · {c.niche}
                  </span>
                </p>
                <div className="explore-info-stats">
                  <span>
                    <strong>{c.followers}</strong> followers
                  </span>
                  <span>
                    <strong>{c.engagement}</strong> engagement
                  </span>
                </div>
                <footer>
                  <span>
                    From <b>{c.price}</b>
                  </span>
                  <i>
                    <Icon name="arrow" size={14} />
                  </i>
                </footer>
              </div>
            </article>
          );
        })}
      </div>

      {!visibleList.length && (
        <div className="empty explore-empty">
          <span>
            <Icon
              name={collection === "liked" ? "heart" : collection === "saved" ? "bookmark" : "search"}
              size={26}
            />
          </span>
          <h3>
            {collection === "liked"
              ? "No liked creators yet"
              : collection === "saved"
                ? "No saved creators yet"
                : "No creators found"}
          </h3>
          <p>
            {collection === "liked"
              ? "Tap the heart on a creator card to keep them here."
              : collection === "saved"
                ? "Tap the bookmark on a creator card to save them here."
                : "Try another name, niche, or clear filters."}
          </p>
          <button
            type="button"
            onClick={() => {
              if (collection !== "all") {
                setCollection("all");
                setFilters({ savedOnly: false });
                void refreshCreators(query, { savedOnly: false });
                return;
              }
              setQuery("");
              setLocalPill("For you");
              const reset = {
                niche: "For you",
                savedOnly: false,
                availableOnly: false,
                category: "all" as const,
                city: "All",
                minFollowers: 0,
                maxFollowers: 10_000_000,
                sort: "match" as const,
              };
              setFilters(reset);
              void refreshCreators("", reset);
            }}
          >
            {collection !== "all" ? "Browse creators" : "Reset filters"}
          </button>
        </div>
      )}
    </div>
  );
}
