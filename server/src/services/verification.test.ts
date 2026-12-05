import { describe, expect, it } from "vitest";
import { requirementsMetFor, type RequirementResult } from "./verification.js";

const req = (over: Partial<RequirementResult>) =>
  ({ key: "creator.x", label: "x", kind: "document", mandatory: true, satisfied: false, state: "missing", ...over }) as RequirementResult;

describe("requirementsMetFor", () => {
  const missingPhoto = req({ key: "creator.profile_photo", state: "missing" });

  it("hides new accounts with a missing mandatory document", () => {
    expect(requirementsMetFor([missingPhoto], false)).toBe(false);
  });

  it("keeps grandfathered accounts visible while a document is not uploaded yet", () => {
    expect(requirementsMetFor([missingPhoto], true)).toBe(true);
  });

  it("keeps grandfathered accounts visible while an uploaded document awaits review", () => {
    expect(requirementsMetFor([req({ state: "pending_review" })], true)).toBe(true);
    expect(requirementsMetFor([req({ state: "pending_review" })], false)).toBe(false);
  });

  it("still hides grandfathered accounts for rejected, expired or revoked documents", () => {
    for (const state of ["rejected", "expired"] as const) expect(requirementsMetFor([req({ state })], true)).toBe(false);
  });

  it("doesn't forgive non-document checks like email or social", () => {
    expect(requirementsMetFor([req({ kind: "email", state: "missing" })], true)).toBe(false);
    expect(requirementsMetFor([req({ kind: "social", state: "missing" })], true)).toBe(false);
  });

  it("ignores optional and satisfied items", () => {
    expect(requirementsMetFor([req({ mandatory: false }), req({ satisfied: true, state: "met" })], false)).toBe(true);
  });
});
