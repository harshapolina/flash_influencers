import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";
import type { AppFlow, Creator, ExploreFilters } from "../../types";
import { HeaderArt } from "../creator/creatorArt";

const PILLS = ["For you", "Fashion", "UGC", "Nearby", "Available"] as const;

const SORT_OPTIONS: Array<{ id: ExploreFilters["sort"]; label: string }> = [
  { id: "match", label: "Best match" },
  { id: "followers", label: "Followers" },
  { id: "price", label: "Price" },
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
  onLike: _onLike,
  onSave,
  onCreator,
  onFilter,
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
  const save = onSave || (() => {});
  const [sortOpen, setSortOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  // Start from Explore's own pill. Home's Instant search shares these filters and sets
  // niche "available now"; that must not carry over and empty the Explore list.
  const [localPill, setLocalPill] = useState<string>(() => {
    const niche = state.filters.niche || "";
    if (niche === "Available now") return "Available";
    return (PILLS as readonly string[]).includes(niche) ? niche : "For you";
  });
  const [collection, setCollection] = useState<"all" | "liked" | "saved">(
    state.filters.savedOnly ? "saved" : "all",
  );

  const sort = state.filters.sort || "match";
  const sortLabel = SORT_OPTIONS.find((item) => item.id === sort)?.label || "Best match";
  const filterCount = activeFilterCount(state.filters);

  useEffect(() => {
    const niche = localPill === "Available" ? "Available now" : localPill || "For you";
    const patch: Partial<ExploreFilters> = {
      availableOnly: localPill === "Available",
      niche,
      bookingMode: localPill === "Available" ? "instant" : undefined,
      freeOnDate: undefined,
      savedOnly: collection === "saved",
    };
    setFilters(patch);
    void refreshCreators(query, patch);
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
    const niche = next === "Available" ? "Available now" : next;
    const patch: Partial<ExploreFilters> = {
      niche,
      availableOnly: next === "Available",
      savedOnly: false,
      bookingMode: next === "Available" ? "instant" : undefined,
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

  const toggleSaved = () => {
    const next = collection === "saved" ? "all" : "saved";
    setCollection(next);
    setFilters({ savedOnly: next === "saved" });
    void refreshCreators(query, { savedOnly: next === "saved" });
  };

  return (
    <div className="screen explore-screen explore-screen-v2 sky-page">
      <StatusBar />
      <HeaderArt variant="discover" />
      <header className="explore-head">
        <div>
          <small>FIND CREATORS</small>
          <h1>Explore</h1>
          <p>{visibleList.length ? `${visibleList.length} ${visibleList.length === 1 ? "creator" : "creators"}` : "Find creators to book"}</p>
        </div>
        <button
          type="button"
          className={`round-button ${collection === "saved" ? "active" : ""}`}
          onClick={toggleSaved}
          aria-label={collection === "saved" ? "Show all creators" : "Show saved creators"}
        >
          <Icon name="bookmark" size={18} fill={collection === "saved"} />
        </button>
      </header>

      <div className="mobile-search explore-search">
        <Icon name="search" size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or city"
          enterKeyHint="search"
        />
        <button type="button" onClick={onFilter} aria-label="Open filters">
          <Icon name="filter" size={17} />
          {filterCount > 0 && <i>{filterCount}</i>}
        </button>
      </div>

      <div className="explore-toolbar">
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

      <div className="explore-grid explore-grid-vertical">
        {visibleList.map((c) => {
          const isSaved = savedIds.includes(c.id);
          const nicheLabel = c.niche ? c.niche.split(" · ")[0] : "";
          return (
            <article
              className="explore-card explore-card-vertical"
              key={c.id}
              onClick={() => onCreator(c)}
            >
              <div className="explore-image">
                <img src={c.image} alt="" loading="lazy" />
                <div className="explore-shade" />
                <button
                  type="button"
                  className={`explore-save ${isSaved ? "active" : ""}`}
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
                <div className="explore-caption">
                  <div>
                    <h3>
                      {c.name}
                      <b aria-hidden>
                        <Icon name="check" size={8} />
                      </b>
                    </h3>
                    <p>
                      {c.city}
                      {nicheLabel ? ` · ${nicheLabel}` : ""}
                      {c.followers ? ` · ${c.followers}` : ""}
                    </p>
                  </div>
                  <strong>{c.price}</strong>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {!visibleList.length && (
        <div className="empty explore-empty">
          <span>
            <Icon name={collection === "saved" ? "bookmark" : "search"} size={24} />
          </span>
          <h3>{collection === "saved" ? "No saved creators" : "No creators found"}</h3>
          <p>
            {collection === "saved"
              ? "Save creators you like to find them here later."
              : "Try a different search or clear filters."}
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
                bookingMode: undefined,
              };
              setFilters(reset);
              void refreshCreators("", reset);
            }}
          >
            {collection !== "all" ? "Browse creators" : "Clear filters"}
          </button>
        </div>
      )}
    </div>
  );
}
