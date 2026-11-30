import { useEffect, useState } from "react";
import { api, type PlaceResult } from "../../lib/api";

export function useDebouncedPlaces(query: string, delayMs = 320) {
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setError("");
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = window.setTimeout(() => {
      void api
        .searchPlaces(q)
        .then((data) => {
          setResults(data.places || []);
          setError("");
        })
        .catch((err) => {
          setResults([]);
          setError(err instanceof Error ? err.message : "Search failed");
        })
        .finally(() => setLoading(false));
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [query, delayMs]);

  return { results, loading, error };
}
