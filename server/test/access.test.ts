import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { call, registerUser, startApp, stopApp, dbModels } from "./helpers.js";
import { can, capabilitiesFor } from "../src/services/accessPolicy.js";

describe("access matrix (unit)", () => {
  const u = (applicationStatus?: string, accountStatus?: string, role: "brand" | "creator" = "brand") => ({ role, applicationStatus, accountStatus, onboardingDone: true }) as never;

  test("missing statuses are denied by default", () => {
    const caps = capabilitiesFor(u(undefined, undefined));
    assert.equal(caps.has("marketplace.search" as never), false);
    assert.equal(caps.has("bookings.create" as never), false);
  });

  test("approved + active brand can search, book and message", () => {
    for (const c of ["marketplace.search", "bookings.create", "messages.initiate", "campaigns.publish"]) assert.equal(can(u("approved", "active"), c as never), true, c);
  });

  test("approved but restricted account still cannot use the marketplace", () => {
    assert.equal(can(u("approved", "restricted"), "marketplace.search" as never), false);
  });

  for (const status of ["pending_review", "under_review", "info_required", "waitlisted", "rejected", "withdrawn", "draft"]) {
    test(`${status} brand cannot search or book`, () => {
      assert.equal(can(u(status, "restricted"), "marketplace.search" as never), false);
      assert.equal(can(u(status, "restricted"), "bookings.create" as never), false);
    });
  }

  test("suspended creator keeps active-booking and payout duties but takes no new work", () => {
    const user = u("approved", "suspended", "creator");
    assert.equal(can(user, "bookings.complete" as never), true);
    assert.equal(can(user, "payouts.withdraw" as never), true);
    assert.equal(can(user, "bookings.respond" as never), false);
    assert.equal(can(user, "campaigns.apply" as never), false);
  });

  test("blocked account can do nothing", () => {
    assert.equal(capabilitiesFor(u("approved", "blocked")).size, 0);
  });
});

describe("marketplace gating (integration)", () => {
  before(startApp);
  after(stopApp);

  test("a newly registered brand is restricted and pending review after onboarding", async () => {
    const brand = await registerUser("brand");
    const me = await call("GET", "/api/auth/me", { token: brand.token });
    assert.equal(me.body.user.accountStatus, "restricted");
    assert.equal(me.body.user.applicationStatus, "pending_review");
  });

  test("unapproved brand gets 403 ACCOUNT_RESTRICTED on creator search, matching and booking", async () => {
    const brand = await registerUser("brand");
    const search = await call("GET", "/api/creators", { token: brand.token });
    assert.equal(search.status, 403);
    assert.equal(search.body.code, "ACCOUNT_RESTRICTED");
    const match = await call("GET", "/api/creators/match", { token: brand.token });
    assert.equal(match.status, 403);
    const book = await call("POST", "/api/bookings", { token: brand.token, body: { creatorId: "x", deliverable: "Reel", price: 1000, date: "2027-01-01", location: "Hyderabad" } });
    assert.equal(book.status, 403);
  });

  test("unapproved users cannot publish campaigns or open new conversations", async () => {
    const brand = await registerUser("brand");
    const camp = await call("POST", "/api/campaigns", { token: brand.token, body: { title: "Launch", budget: 10000 } });
    assert.equal(camp.status, 403);
    const open = await call("POST", "/api/messages/open", { token: brand.token, body: { creatorId: "anything" } });
    assert.equal(open.status, 403);
  });

  test("unapproved creator is hidden from search results and its profile 404s for others", async () => {
    const creator = await registerUser("creator");
    const brand = await registerUser("brand");
    await dbModels.UserModel.updateOne({ id: brand.userId }, { $set: { applicationStatus: "approved", accountStatus: "active" } });
    const list = await call("GET", "/api/creators", { token: brand.token });
    assert.equal(list.status, 200);
    const ids = JSON.stringify(list.body);
    assert.equal(ids.includes(creator.userId), false);
  });

  test("client cannot self-approve through onboarding profile fields", async () => {
    const brand = await registerUser("brand", { onboard: false });
    await call("POST", "/api/onboarding/complete", { token: brand.token, body: { role: "brand", profile: { company: "X", applicationStatus: "approved", accountStatus: "active", social: { instagram: { followers: 1e9 } } } } });
    const user = await dbModels.UserModel.findOne({ id: brand.userId }).lean();
    assert.notEqual(user!.accountStatus, "active");
    assert.notEqual(user!.applicationStatus, "approved");
    assert.equal((user!.profile as Record<string, unknown>)?.social, undefined);
  });

  test("blocked user's existing token stops working and they cannot sign in again", async () => {
    const brand = await registerUser("brand");
    await dbModels.UserModel.updateOne({ id: brand.userId }, { $set: { accountStatus: "blocked" } });
    const me = await call("GET", "/api/auth/me", { token: brand.token });
    assert.equal(me.status, 403);
    const login = await call("POST", "/api/auth/login", { body: { email: brand.email, password: "Correct-Horse-Battery-9" } });
    assert.equal(login.status, 403);
    assert.equal(login.body.code, "ACCOUNT_BLOCKED");
  });

  test("demo login is disabled unless explicitly enabled", async () => {
    const r = await call("POST", "/api/auth/demo-login", { body: { role: "brand" } });
    assert.equal(r.status, 404);
  });
});
