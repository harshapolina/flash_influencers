import { readFileSync } from "node:fs";
import { GoogleAuth } from "google-auth-library";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";

type FcmResult = { ok: boolean; mode: "http-v1" | "legacy" | "none"; status?: number };

let cachedAuth: GoogleAuth | null = null;
let cachedProjectId: string | null = null;

function loadServiceAccount() {
  const json = process.env.FCM_SERVICE_ACCOUNT_JSON || "";
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FCM_SERVICE_ACCOUNT_PATH || "";
  if (json) {
    try {
      return JSON.parse(json) as { project_id?: string; client_email?: string; private_key?: string };
    } catch {
      logger.warn("FCM_SERVICE_ACCOUNT_JSON is invalid JSON");
      return null;
    }
  }
  if (path) {
    try {
      return JSON.parse(readFileSync(path, "utf8")) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
    } catch (err) {
      logger.warn("Unable to read FCM service account file", {
        message: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }
  return null;
}

async function getAccessToken(): Promise<{ token: string; projectId: string } | null> {
  const sa = loadServiceAccount();
  if (!sa?.client_email || !sa.private_key || !sa.project_id) return null;
  if (!cachedAuth) {
    cachedAuth = new GoogleAuth({
      credentials: sa,
      scopes: ["https://www.googleapis.com/auth/firebase.messaging"],
    });
    cachedProjectId = sa.project_id;
  }
  const client = await cachedAuth.getClient();
  const tokenResponse = await client.getAccessToken();
  const token = typeof tokenResponse === "string" ? tokenResponse : tokenResponse?.token;
  if (!token || !cachedProjectId) return null;
  return { token, projectId: cachedProjectId };
}

export function fcmConfigured() {
  return Boolean(loadServiceAccount() || config.fcm.serverKey);
}

export async function sendFcmPush(opts: {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<FcmResult> {
  const v1 = await getAccessToken().catch(() => null);
  if (v1) {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${v1.projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${v1.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token: opts.token,
            notification: { title: opts.title, body: opts.body },
            data: opts.data || {},
            android: { priority: "HIGH" },
          },
        }),
      },
    );
    return { ok: res.ok, mode: "http-v1", status: res.status };
  }

  if (config.fcm.serverKey) {
    const res = await fetch("https://fcm.googleapis.com/fcm/send", {
      method: "POST",
      headers: {
        Authorization: `key=${config.fcm.serverKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: opts.token,
        notification: { title: opts.title, body: opts.body },
        data: opts.data || {},
      }),
    });
    return { ok: res.ok, mode: "legacy", status: res.status };
  }

  return { ok: false, mode: "none" };
}
