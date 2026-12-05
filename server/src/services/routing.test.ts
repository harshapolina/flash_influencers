import { afterEach, describe, expect, it, vi } from "vitest";
import { estimateTravel, travelTimesTo } from "./routing.js";

const brand = { lat: 12.9803, lon: 80.1884 };
const near = { lat: 12.99, lon: 80.2 };
const far = { lat: 13.08, lon: 80.27 };

afterEach(() => vi.unstubAllGlobals());

describe("road travel times to the brand", () => {
  it("asks the router once for all creators and uses its road times", async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      new Response(JSON.stringify({ durations: [[420], [1500]], distances: [[2100], [14800]] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await travelTimesTo(brand, [near, far]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/table/v1/driving/");
    expect(a).toEqual({ etaMin: 7, roadKm: 2.1, source: "road" });
    expect(b).toEqual({ etaMin: 25, roadKm: 14.8, source: "road" });
  });

  it("serves repeat lookups from cache without calling the router", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const [a] = await travelTimesTo(brand, [near]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(a.source).toBe("road");
  });

  it("falls back to an estimate when the router is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const origin = { lat: 12.95, lon: 80.15 };
    const [t] = await travelTimesTo(brand, [origin]);
    expect(t).toEqual(estimateTravel(origin, brand));
    expect(t.source).toBe("estimate");
    expect(t.etaMin).toBeGreaterThan(0);
  });
});
