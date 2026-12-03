import { describe, expect, it } from "vitest";
import * as L from "./location";

describe("location maths", () => {
  it("measures real distances between Mumbai localities", () => {
    const bandra = L.presetPlace("Bandra West");
    const bkc = L.presetPlace("Bandra Kurla Complex");
    const km = L.distanceKm(bandra, bkc);
    expect(km).toBeGreaterThan(3.6);
    expect(km).toBeLessThan(4.4);
  });

  it("is accurate to metres for short hops", () => {
    // 0.001° latitude ≈ 111 m everywhere
    const a = { lat: 19.0596, lng: 72.8295 };
    const m = L.distanceKm(a, { lat: a.lat + 0.001, lng: a.lng }) * 1000;
    expect(m).toBeGreaterThan(108);
    expect(m).toBeLessThan(114);
  });

  it("formats distances for people", () => {
    expect(L.formatDistance(0.234)).toBe("230 m");
    expect(L.formatDistance(3.94)).toBe("3.9 km");
    expect(L.formatDistance(42.6)).toBe("43 km");
    expect(L.formatAccuracy(12.4)).toBe("±12 m");
  });

  it("grades GPS accuracy", () => {
    expect(L.accuracyLevel(15)).toBe("high");
    expect(L.accuracyLevel(120)).toBe("medium");
    expect(L.accuracyLevel(2000)).toBe("low");
  });

  it("finds the nearest locality", () => {
    expect(L.nearestLocality({ lat: 19.061, lng: 72.831 }).area).toBe("Bandra West");
    expect(L.nearestLocality({ lat: 12.936, lng: 77.625 }).area).toBe("Koramangala");
  });

  it("zooms the map so the radius circle fits", () => {
    const zSmall = L.zoomForRadius(19.06, 1, 360);
    const zBig = L.zoomForRadius(19.06, 25, 360);
    expect(zSmall).toBeGreaterThan(zBig);
    const diameterPx = (2 * 1000) / L.metresPerPixel(19.06, zSmall);
    expect(diameterPx).toBeLessThanOrEqual(360 * 0.72);
    expect(diameterPx).toBeGreaterThan(360 * 0.36);
  });

  it("searches the offline gazetteer", () => {
    expect(L.searchLocal("kora")[0].area).toBe("Koramangala");
    expect(L.searchLocal("")).toEqual([]);
  });
});
