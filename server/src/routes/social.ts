import { Router } from "express";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { config } from "../config.js";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import {
  instagramConfigured,
  syncInstagramApiAccount,
  syncInstagramUnifiedAccount,
} from "../services/social/instagram.js";
import { persistSocialConnection, publicAccountsFromUserProfile } from "../services/social/sync.js";
import { syncYouTube, youtubeApiConfigured } from "../services/social/youtube.js";
import { fail, ok, publicUser } from "../utils/http.js";

const stateSecret = new TextEncoder().encode(config.jwtSecret);

export const socialRouter = Router();

function cleanHandle(value: string) {
  return value.trim().replace(/^@/, "").replace(/\/+$/, "").split("/").filter(Boolean).pop() || "";
}

async function signInstagramState(userId: string) {
  return new SignJWT({ purpose: "instagram" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(stateSecret);
}

async function readInstagramState(state: string) {
  const { payload } = await jwtVerify(state, stateSecret);
  if (payload.purpose !== "instagram" || !payload.sub) {
    throw new Error("Instagram login expired. Try again.");
  }
  return payload.sub;
}

async function instagramPost(url: string, body: URLSearchParams) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) {
    throw new Error(
      data.error_message || data.error?.message || "Instagram did not approve the connection.",
    );
  }
  return data;
}

async function instagramGet(url: string) {
  const response = await fetch(url);
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) {
    throw new Error(data.error?.message || "Instagram did not return this account.");
  }
  return data;
}

function instagramResultPage(okConnect: boolean, message = "") {
  const payload = JSON.stringify({ type: "orbitly-instagram", ok: okConnect, error: message });
  return `<!doctype html><html><body style="font-family:sans-serif;padding:32px"><p>${
    okConnect ? "Instagram connected. You can close this window." : "Instagram was not connected."
  }</p><script>if(window.opener){window.opener.postMessage(${payload},"*");}setTimeout(()=>window.close(),400);</script></body></html>`;
}

socialRouter.get("/instagram/callback", async (req, res) => {
  const error = typeof req.query.error_description === "string" ? req.query.error_description : "";
  if (error || req.query.error) {
    return res
      .status(200)
      .type("html")
      .send(instagramResultPage(false, error || "You closed Instagram before approving."));
  }
  try {
    const code = String(req.query.code || "");
    const userId = await readInstagramState(String(req.query.state || ""));
    if (!code || !instagramConfigured()) throw new Error("Instagram login expired. Try again.");

    if (config.instagram.configId) {
      const exchanged = await instagramGet(
        `https://graph.facebook.com/v21.0/oauth/access_token?client_id=${encodeURIComponent(config.instagram.appId)}&client_secret=${encodeURIComponent(config.instagram.appSecret)}&redirect_uri=${encodeURIComponent(config.instagram.redirectUri)}&code=${encodeURIComponent(code)}`,
      );
      const accessToken = String(exchanged.access_token || "");
      if (!accessToken) throw new Error("Instagram did not return a login token.");
      const { account, rawMedia } = await syncInstagramUnifiedAccount(accessToken);
      await persistSocialConnection({ userId, account, media: rawMedia });
      return res.status(200).type("html").send(instagramResultPage(true));
    }

    const short = await instagramPost(
      "https://api.instagram.com/oauth/access_token",
      new URLSearchParams({
        client_id: config.instagram.appId,
        client_secret: config.instagram.appSecret,
        grant_type: "authorization_code",
        redirect_uri: config.instagram.redirectUri,
        code,
      }),
    );
    const shortToken = String(short.access_token || short.data?.[0]?.access_token || "");
    if (!shortToken) throw new Error("Instagram did not return a login token.");
    const long = (await instagramGet(
      `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(config.instagram.appSecret)}&access_token=${encodeURIComponent(shortToken)}`,
    ).catch(() => ({ access_token: shortToken }))) as {
      access_token?: string;
      expires_in?: number;
    };
    const accessToken = String(long.access_token || shortToken);
    const { account, rawMedia } = await syncInstagramApiAccount(
      accessToken,
      Number(long.expires_in) || undefined,
    );
    await persistSocialConnection({ userId, account, media: rawMedia });
    return res.status(200).type("html").send(instagramResultPage(true));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Instagram did not approve the connection.";
    const friendly = /personal|professional|business/i.test(message)
      ? "Instagram only shares followers from a professional account. In the Instagram app, switch this account to Professional, then approve Orbitly."
      : message;
    return res.status(200).type("html").send(instagramResultPage(false, friendly));
  }
});

socialRouter.use(requireAuth);

socialRouter.get("/status", (_req, res) => {
  return ok(res, {
    instagram: {
      configured: instagramConfigured(),
      redirectUri: config.instagram.redirectUri || null,
    },
    youtube: {
      dataApiConfigured: youtubeApiConfigured(),
      mode: youtubeApiConfigured() ? "youtube_data_api" : "public_fallback",
    },
  });
});

socialRouter.get("/instagram/start", async (req: AuthedRequest, res) => {
  if (!instagramConfigured()) {
    return fail(
      res,
      new Error(
        "Instagram login is not set up on this server yet. Add the Instagram app id, secret and config id from Meta, then try again.",
      ),
      503,
    );
  }
  const state = await signInstagramState(req.user!.id);
  const url = new URL("https://www.facebook.com/dialog/oauth");
  url.searchParams.set("client_id", config.instagram.appId);
  url.searchParams.set("config_id", config.instagram.configId);
  url.searchParams.set("redirect_uri", config.instagram.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("display", "popup");
  url.searchParams.set("prompt", "login");
  url.searchParams.set("state", state);
  return ok(res, { url: url.toString() });
});

socialRouter.get("/accounts", async (req: AuthedRequest, res) => {
  const accounts = publicAccountsFromUserProfile(req.user?.profile);
  return ok(res, { accounts });
});

/** @deprecated prefer /accounts — keeps token-free shape */
socialRouter.get("/", async (req: AuthedRequest, res) => {
  const accounts = publicAccountsFromUserProfile(req.user?.profile);
  return ok(res, { accounts });
});

socialRouter.post("/connect", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        platform: z.enum(["instagram", "youtube"]),
        handle: z.string().min(2).max(80),
      })
      .parse(req.body);
    if (body.platform === "instagram") {
      return fail(
        res,
        new Error(
          "Instagram connects through Instagram’s own login. Tap Continue with Instagram.",
        ),
      );
    }
    const handle = cleanHandle(body.handle);
    if (!/^[A-Za-z0-9._]+$/.test(handle)) {
      return fail(res, new Error("Use the public username only, without spaces."));
    }
    const { account, rawMedia } = await syncYouTube(handle);
    const user = await persistSocialConnection({
      userId: req.user!.id,
      account,
      media: rawMedia,
    });
    const publicAccount = publicAccountsFromUserProfile(user?.profile).find(
      (a) => a.platform === "youtube",
    );
    return ok(res, { account: publicAccount, user: publicUser(user!) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not connect that account";
    return fail(
      res,
      new Error(
        message.includes("not found")
          ? message
          : "That account could not be confirmed. Check the username and try again.",
      ),
    );
  }
});

socialRouter.post("/accounts/:platform/sync", async (req: AuthedRequest, res) => {
  try {
    const platform = req.params.platform;
    if (platform !== "instagram" && platform !== "youtube") {
      return fail(res, new Error("Unsupported platform"), 400);
    }
    const social = (req.user!.profile?.social as Record<string, any>) || {};
    const existing = social[platform];
    if (!existing) return fail(res, new Error("Account not connected"), 404);

    if (platform === "instagram") {
      const token = existing.accessToken;
      if (!token) {
        return fail(res, new Error("Reconnect Instagram to refresh metrics"), 400);
      }
      const synced = existing.providerAccountId
        ? await syncInstagramUnifiedAccount(token).catch(() =>
            syncInstagramApiAccount(token),
          )
        : await syncInstagramApiAccount(token);
      const user = await persistSocialConnection({
        userId: req.user!.id,
        account: synced.account,
        media: synced.rawMedia,
      });
      return ok(res, {
        account: publicAccountsFromUserProfile(user?.profile).find((a) => a.platform === "instagram"),
      });
    }

    const handle = cleanHandle(String(existing.handle || ""));
    const synced = await syncYouTube(handle);
    const user = await persistSocialConnection({
      userId: req.user!.id,
      account: synced.account,
      media: synced.rawMedia,
    });
    return ok(res, {
      account: publicAccountsFromUserProfile(user?.profile).find((a) => a.platform === "youtube"),
    });
  } catch (error) {
    return fail(res, error);
  }
});

socialRouter.delete("/:platform", async (req: AuthedRequest, res) => {
  try {
    const platform = req.params.platform;
    if (platform !== "instagram" && platform !== "youtube") {
      return fail(res, new Error("Unknown platform"));
    }
    const current = await store.findUserById(req.user!.id);
    if (!current) return fail(res, new Error("User not found"), 404);
    const social = { ...((current.profile?.social as Record<string, unknown>) || {}) };
    delete social[platform];
    const user = await store.updateUser(req.user!.id, {
      profile: { ...(current.profile || {}), social },
      updatedAt: new Date().toISOString(),
    });
    if (current.role === "creator") {
      const linked = await store.findCreatorByUserId(req.user!.id);
      if (linked) {
        const remaining = publicAccountsFromUserProfile(user?.profile);
        await store.patchCreator(linked.id, {
          socialSummary: remaining.length
            ? {
                ownershipVerified: remaining.some((a) => a.ownershipVerified),
                connectionStatus: remaining[0].connectionStatus,
                handle: remaining[0].handle,
                followersCount: remaining[0].metrics.followers ?? null,
                engagementRate: remaining[0].metrics.engagementRate ?? null,
                avgViews: remaining[0].metrics.avgViews ?? null,
                lastSyncedAt: remaining[0].lastSyncedAt,
              }
            : {
                ownershipVerified: false,
                connectionStatus: "disconnected",
              },
        });
      }
    }
    return ok(res, { user: publicUser(user!) });
  } catch (error) {
    return fail(res, error);
  }
});
