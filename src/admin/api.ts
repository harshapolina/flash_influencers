/**
 * Admin API client. The access token lives only in memory; the refresh token is an
 * HttpOnly cookie the browser sends to /api/admin/auth. Step-up prompts are handled here
 * so every screen gets them for free.
 */
import { Capacitor } from "@capacitor/core";

/** Inside the Android/iOS app the console talks to the API host directly. */
const IN_APP = Capacitor.isNativePlatform();
function nativeApiBase() {
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  if (configured) return configured.replace(/\/$/, "");
  return Capacitor.getPlatform() === "android" ? "http://10.0.2.2:3001/api" : "http://localhost:3001/api";
}
const BASE = IN_APP ? `${nativeApiBase()}/admin` : (import.meta.env.VITE_ADMIN_API_URL as string | undefined) || "/api/admin";
/** Server paths like /api/admin/documents/… resolved against the API host. */
export const absoluteUrl = (path: string) => (IN_APP && path.startsWith("/") ? new URL(path, nativeApiBase()).toString() : path);

/**
 * The app can't hold the browser's HttpOnly refresh cookie for another host, so the server hands
 * the refresh token to the app shell and the app keeps it in its private storage.
 */
const RT_KEY = "orbitly.admin.refresh";
const storedRefresh = {
  get: () => (IN_APP ? localStorage.getItem(RT_KEY) : null),
  set: (token?: string) => {
    if (!IN_APP) return;
    if (token) localStorage.setItem(RT_KEY, token);
    else localStorage.removeItem(RT_KEY);
  },
};

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let stepUpHandler: (() => Promise<boolean>) | null = null;
let onSignedOut: (() => void) | null = null;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setStepUpHandler(fn: () => Promise<boolean>) {
  stepUpHandler = fn;
}

export function setSignedOutHandler(fn: () => void) {
  onSignedOut = fn;
}

export type Session = {
  accessToken: string;
  admin: AdminProfile;
  permissions: string[];
  scope: "all" | "assigned";
  recoveryCodes?: string[];
  newDevice?: boolean;
  /** Only for the app shell (see storedRefresh). */
  refreshToken?: string;
};

export type AdminProfile = { id: string; email: string; name: string; roleIds: string[]; status: string; mfaEnabled: boolean; lastLoginAt?: string; createdAt: string; invitePending?: boolean };

async function raw<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Orbitly-Admin", "1");
  if (IN_APP) headers.set("X-Orbitly-Admin-Client", "app");
  if (init.body && !(init.body instanceof Blob) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: "same-origin" });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  if (res.ok) {
    const type = res.headers.get("Content-Type") || "";
    return (type.includes("json") ? res.json() : res.blob()) as Promise<T>;
  }
  const body = await res.json().catch(() => ({}));
  const err = new ApiError(body.error || `Request failed (${res.status})`, res.status, body.code, body.details);
  if (retry && res.status === 401 && body.code === "ADMIN_AUTH" && !path.startsWith("/auth/")) {
    if (await refresh()) return raw<T>(path, init, false);
    onSignedOut?.();
  }
  if (retry && res.status === 403 && body.code === "STEP_UP_REQUIRED" && stepUpHandler) {
    if (await stepUpHandler()) return raw<T>(path, init, false);
  }
  throw err;
}

export async function refresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const saved = storedRefresh.get();
        const session = await raw<Session>("/auth/refresh", { method: "POST", ...(saved ? { body: json({ refreshToken: saved }) } : {}) }, false);
        storedRefresh.set(session.refreshToken);
        accessToken = session.accessToken;
        latestSession = session;
        return true;
      } catch (error) {
        accessToken = null;
        if (error instanceof ApiError && error.status === 401) storedRefresh.set(undefined);
        return false;
      } finally {
        setTimeout(() => (refreshing = null), 0);
      }
    })();
  }
  return refreshing;
}

export let latestSession: Session | null = null;

/** Records a fresh sign-in so refresh and sign-in share one source of truth. */
export function toSession(session: Session) {
  latestSession = session;
  accessToken = session.accessToken;
  storedRefresh.set(session.refreshToken);
  return session;
}

const json = (body: unknown) => JSON.stringify(body);
const qs = (params: Record<string, unknown>) => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : "";
};

export const adminApi = {
  login: (email: string, password: string) => raw<{ mfaToken: string; mfaSetupRequired: boolean }>("/auth/login", { method: "POST", body: json({ email, password }) }),
  mfaSetup: (mfaToken: string) => raw<{ otpauthUri: string; secret: string }>("/auth/mfa/setup", { method: "POST", body: json({ mfaToken }) }),
  mfaVerify: (mfaToken: string, code: string) => raw<Session>("/auth/mfa/verify", { method: "POST", body: json({ mfaToken, code }) }),
  mfaRecover: (mfaToken: string, recoveryCode: string) => raw<Session>("/auth/mfa/recover", { method: "POST", body: json({ mfaToken, recoveryCode }) }),
  logout: () => {
    const saved = storedRefresh.get();
    storedRefresh.set(undefined);
    return raw<{ ok: true }>("/auth/logout", { method: "POST", ...(saved ? { body: json({ refreshToken: saved }) } : {}) });
  },
  me: () => raw<{ admin: AdminProfile; permissions: string[]; scope: string; session: { id: string; expiresAt: string; stepUpAt?: string }; recoveryCodesLeft: number }>("/auth/me"),
  stepUp: (code: string) => raw<{ stepUpAt: string }>("/auth/step-up", { method: "POST", body: json({ code }) }),
  sessions: () => raw<{ sessions: AdminSessionRow[] }>("/auth/sessions"),
  revokeSession: (id: string) => raw("/auth/sessions/" + encodeURIComponent(id) + "/revoke", { method: "POST" }),
  revokeAll: (keepCurrent: boolean) => raw("/auth/sessions/revoke-all", { method: "POST", body: json({ keepCurrent }) }),
  changePassword: (currentPassword: string, newPassword: string) => raw("/auth/password", { method: "POST", body: json({ currentPassword, newPassword }) }),
  inspectInvite: (token: string) => raw<{ email: string; name: string; reset: boolean }>("/auth/invite/inspect", { method: "POST", body: json({ token }) }),
  acceptInvite: (token: string, password: string) => raw<{ ok: true; email: string }>("/auth/invite/accept", { method: "POST", body: json({ token, password }) }),

  dashboard: (filters: Record<string, unknown>) => raw<Dashboard>("/dashboard" + qs(filters)),

  users: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; users: UserRow[]; sensitive: boolean }>("/users" + qs(params)),
  exportUsers: (params: Record<string, unknown>) => raw<Blob>("/users/export" + qs(params)),
  user: (id: string) => raw<UserDetail>("/users/" + encodeURIComponent(id)),
  updateUser: (id: string, body: { name?: string; city?: string; reason: string }) => raw("/users/" + encodeURIComponent(id), { method: "PATCH", body: json(body) }),
  addNote: (id: string, text: string) => raw("/users/" + encodeURIComponent(id) + "/notes", { method: "POST", body: json({ text }) }),
  accountAction: (id: string, action: "suspend" | "block" | "restore", reason: string) => raw("/users/" + encodeURIComponent(id) + "/account", { method: "POST", body: json({ action, reason }) }),
  bulk: (body: { ids: string[]; action: "suspend" | "restore" | "assign_reviewer"; reason: string; reviewerId?: string }) =>
    raw<{ succeeded: number; failed: number; results: { id: string; ok: boolean; error?: string }[] }>("/users/bulk", { method: "POST", body: json(body) }),

  applications: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; applications: ApplicationRow[] }>("/applications" + qs(params)),
  application: (id: string) => raw<{ application: Application; requirements: Requirement[]; overrideRequests: OverrideRequest[] }>("/applications/" + encodeURIComponent(id)),
  appAction: (id: string, action: string, body: Record<string, unknown>) => raw<{ application?: Application; pendingOverrideId?: string; message?: string }>(`/applications/${encodeURIComponent(id)}/${action}`, { method: "POST", body: json(body) }),
  overrides: () => raw<{ overrides: OverrideRequest[] }>("/applications/overrides"),
  decideOverride: (id: string, body: { decision: "approve" | "reject"; reason: string; expectedVersion: number }) => raw(`/applications/overrides/${encodeURIComponent(id)}/decide`, { method: "POST", body: json(body) }),

  documentQueue: () => raw<{ documents: (DocumentRow & { userId: string; userName?: string; userRole?: string })[] }>("/documents/queue"),
  document: (id: string) => raw<{ document: DocumentRow & { userId: string; history: HistoryEntry[]; scanDetail?: string }; versions: DocumentRow[]; canDownload: boolean }>("/documents/" + encodeURIComponent(id)),
  documentLink: (id: string, disposition: "inline" | "attachment") => raw<{ url: string; mimeType: string }>(`/documents/${encodeURIComponent(id)}/link`, { method: "POST", body: json({ disposition }) }),
  documentAction: (id: string, action: string, body: { expectedRev: number; reason?: string; expiresAt?: string }) => raw(`/documents/${encodeURIComponent(id)}/${action}`, { method: "POST", body: json(body) }),

  waitlist: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; entries: WaitlistRow[]; reasons: Record<string, string> }>("/waitlist" + qs(params)),
  waitlistPolicy: () => raw<{ policy: WaitlistPolicy; counters: { key: string; admitted: number }[] }>("/waitlist/policy"),
  saveWaitlistPolicy: (policy: WaitlistPolicy) => raw("/waitlist/policy", { method: "PUT", body: json(policy) }),
  waitlistAction: (id: string, action: string, body: Record<string, unknown>) => raw(`/waitlist/${encodeURIComponent(id)}/${action}`, { method: "POST", body: json(body) }),
  admitBatch: (body: { role: "brand" | "creator"; city?: string; limit?: number }) => raw<{ admitted: number; results: { entryId: string; ok: boolean; error?: string }[] }>("/waitlist/admit-batch", { method: "POST", body: json(body) }),

  admins: () => raw<{ admins: AdminProfile[] }>("/admins"),
  reviewers: () => raw<{ reviewers: { id: string; name: string; roleIds: string[] }[] }>("/admins/reviewers"),
  inviteAdmin: (body: { email: string; name: string; roleIds: string[] }) => raw<{ admin: AdminProfile; emailDelivered: boolean; inviteLink?: string }>("/admins/invite", { method: "POST", body: json(body) }),
  setAdminRoles: (id: string, roleIds: string[], reason: string) => raw(`/admins/${encodeURIComponent(id)}/roles`, { method: "POST", body: json({ roleIds, reason }) }),
  setAdminStatus: (id: string, status: string, reason: string) => raw(`/admins/${encodeURIComponent(id)}/status`, { method: "POST", body: json({ status, reason }) }),
  resetAdmin: (id: string, reason: string) => raw<{ emailDelivered: boolean; inviteLink?: string }>(`/admins/${encodeURIComponent(id)}/reset-credentials`, { method: "POST", body: json({ reason }) }),
  roles: () => raw<{ roles: Role[]; permissions: Record<string, string> }>("/admins/roles"),
  createRole: (body: Omit<Role, "id" | "system" | "members">) => raw("/admins/roles", { method: "POST", body: json(body) }),
  updateRole: (id: string, body: Omit<Role, "id" | "system" | "members">) => raw("/admins/roles/" + encodeURIComponent(id), { method: "PUT", body: json(body) }),
  deleteRole: (id: string) => raw("/admins/roles/" + encodeURIComponent(id), { method: "DELETE" }),

  audit: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; events: AuditEvent[] }>("/audit" + qs(params)),
  verifyAudit: () => raw<{ ok: boolean; checked: number; problems: { seq: number; problem: string }[] }>("/audit/verify"),
  exportAudit: (params: Record<string, unknown>) => raw<Blob>("/audit/export" + qs(params)),

  requirements: () => raw<{ requirements: Requirement[]; documentTypes: Record<string, string> }>("/settings/requirements"),
  saveRequirement: (key: string, body: Record<string, unknown>) => raw("/settings/requirements/" + encodeURIComponent(key), { method: "PUT", body: json(body) }),
  system: () => raw<Record<string, unknown>>("/settings/system"),

  resolveBooking: (id: string, outcome: "refund" | "release", reason: string) => raw<{ booking: Record<string, unknown> }>(`/bookings/${encodeURIComponent(id)}/resolve`, { method: "POST", body: json({ outcome, reason }) }),
  bookings: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; bookings: Record<string, unknown>[] }>("/bookings" + qs(params)),
  campaigns: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; campaigns: Record<string, unknown>[] }>("/campaigns" + qs(params)),
  finance: (params: Record<string, unknown>) => raw<{ notice: string; total: number; page: number; pageSize: number; ledger: Record<string, unknown>[] }>("/finance" + qs(params)),
  support: (params: Record<string, unknown>) => raw<{ total: number; page: number; pageSize: number; tickets: Ticket[] }>("/support" + qs(params)),
  replyTicket: (id: string, text: string, status?: string) => raw(`/support/${encodeURIComponent(id)}/reply`, { method: "POST", body: json({ text, status }) }),
  privacy: () => raw<{ requests: Record<string, unknown>[] }>("/privacy"),
  resolvePrivacy: (id: string, outcome: "completed" | "rejected", resolution: string) => raw(`/privacy/${encodeURIComponent(id)}/resolve`, { method: "POST", body: json({ outcome, resolution }) }),
};

export type AdminSessionRow = { id: string; current: boolean; createdAt: string; lastSeenAt?: string; expiresAt: string; revokedAt?: string; revokeReason?: string; ip?: string; userAgent?: string; active: boolean };
export type Metric = { value: number | null; unavailableReason?: string; definition?: string };
export type Dashboard = {
  generatedAt: string;
  users: Record<string, { total: number; brand: number; creator: number; label: string; definition: string }>;
  administrators: Metric;
  ratio: { brands: number; creators: number };
  funnel: { step: string; value: number }[];
  trends: { from: string; to: string; registrations: { day: string; role: string; count: number }[]; decisions: { day: string; decision: string; count: number }[] };
  geography: { city: string; brand: number; creator: number }[];
  operations: Record<string, Metric>;
  recentActivity: { id: string; at: string; actorId: string; action: string; targetType?: string; targetId?: string; result: string }[] | null;
};
export type UserRow = {
  id: string;
  avatarUrl: string | null;
  name: string;
  displayName: string;
  email: string;
  phone: string;
  role: "brand" | "creator";
  createdAt: string;
  lastActiveAt: string | null;
  accountStatus: string;
  applicationStatus: string;
  onboardingPercent: number;
  emailVerified: boolean;
  phoneVerified: boolean;
  identityVerified: boolean;
  documentStatus: string;
  socialConnected: boolean;
  city: string;
  assignedReviewer: { id: string; name: string } | null;
};
export type HistoryEntry = { from: string; to: string; by?: string; byType: string; at: string; reason?: string; auditId?: string };
export type Application = {
  id: string;
  userId: string;
  role: string;
  status: string;
  version: number;
  cycle: number;
  cityKey?: string;
  category?: string;
  assignedReviewerId?: string;
  assignedReviewerName?: string | null;
  submittedAt?: string;
  decidedAt?: string;
  escalated?: boolean;
  escalationReason?: string;
  userFacingReason?: string;
  infoRequests: { id: string; message: string; items: string[]; requestedAt: string; resolvedAt?: string }[];
  overrides: { requirementKeys: string[]; reason: string; by: string; approvedBy?: string; at: string }[];
  history: HistoryEntry[];
};
export type ApplicationRow = {
  id: string;
  userId: string;
  role: string;
  status: string;
  version: number;
  escalated: boolean;
  submittedAt?: string;
  cityKey?: string;
  category?: string;
  assignedReviewer: { id: string; name: string } | null;
  user: { name: string; email: string; avatarUrl?: string; accountStatus: string; requirementsMet: boolean } | null;
};
export type Requirement = {
  key: string;
  role: string;
  label: string;
  description?: string;
  kind: string;
  documentType?: string;
  mandatory: boolean;
  overridable: boolean;
  highRisk: boolean;
  validityDays: number;
  active: boolean;
  businessTypes?: string[];
  satisfied?: boolean;
  state?: string;
  detail?: string;
  documentId?: string;
};
export type OverrideRequest = { id: string; applicationId: string; userId: string; requirementKeys: string[]; reason: string; requestedBy: string; requestedAt: string; status: string };
export type DocumentRow = { id: string; type: string; label: string; version: number; status: string; mimeType?: string; size?: number; scanStatus: string; uploadedAt: string; expiresAt?: string; reviewedAt?: string; rejectionReason?: string; superseded: boolean; rev?: number; history?: HistoryEntry[] };
export type UserDetail = {
  user: {
    id: string;
    name: string;
    displayName: string;
    email: string;
    phone: string;
    role: "brand" | "creator";
    avatarUrl: string | null;
    authProvider: string;
    emailVerified: boolean;
    phoneVerified: boolean;
    identityVerified: boolean;
    requirementsMet: boolean;
    accountStatus: string;
    applicationStatus: string;
    city: string;
    createdAt: string;
    updatedAt: string;
    lastActiveAt: string | null;
    onboarding: { done: boolean; step: number; phase: string; percent: number; items: { key: string; done: boolean }[] };
    capabilities: string[];
  };
  sensitive: boolean;
  application: Application;
  requirements: Requirement[];
  documents: DocumentRow[];
  notes: { id: string; adminName: string; text: string; createdAt: string }[] | null;
  supportTickets: { id: string; subject: string; status: string; createdAt: string }[] | null;
  waitlist: { id: string; status: string; reason: string; reasonNote?: string; priority: number; enteredAt: string; closedAt?: string }[];
  privacyRequests: { id: string; type: string; status: string; createdAt: string }[];
  activityDays: string[];
  timeline: { id: string; at: string; actorType: string; actorId?: string; action: string; reason?: string; before?: unknown; after?: unknown; result: string }[] | null;
  creatorProfile?: Record<string, unknown> | null;
  social?: { platform: string; handle?: string; url?: string; followers: number | null; following: number | null; posts: number | null; views: number | null; viewRate: number | null; syncedAt: string | null; source: string; freshness: string }[];
  languages?: string | null;
  bookings?: Record<string, unknown>[];
  ledger?: Record<string, unknown>[] | null;
  audienceInsightsNote?: string;
  business?: Record<string, unknown>;
  campaigns?: Record<string, unknown>[];
  completedCollaborations?: number;
  bookedValueCompleted?: number;
  teamMembersNote?: string;
};
export type WaitlistRow = {
  id: string;
  userId: string;
  role: string;
  city?: string;
  cityKey?: string;
  category?: string;
  reason: string;
  reasonNote?: string;
  priority: number;
  priorityCategory: string;
  status: string;
  enteredAt: string;
  position: { position: number; total: number } | null;
  assignedReviewerName: string | null;
  user: { name: string; email: string; createdAt: string; onboardingDone: boolean; requirementsMet: boolean; accountStatus: string; applicationStatus: string } | null;
  invitations: { id: string; status: string; sentAt: string; expiresAt: string; acceptedAt?: string; resendCount: number }[];
};
export type WaitlistPolicy = {
  launchedCities: string[];
  maxCreatorsPerCity: Record<string, number>;
  maxBrandsPerCity: Record<string, number>;
  defaultMaxCreatorsPerCity: number | null;
  defaultMaxBrandsPerCity: number | null;
  roleCapacity: { creator: number | null; brand: number | null };
  categoryLimits: Record<string, number>;
  invitationTtlHours: number;
  maxResends: number;
  batchSize: number;
};
export type Role = { id: string; name: string; description?: string; permissions: string[]; scope: "all" | "assigned"; system: boolean; members: number };
export type AuditEvent = { id: string; seq: number; at: string; actorType: string; actorId?: string; actorRoles?: string[]; action: string; category: string; targetType?: string; targetId?: string; before?: unknown; after?: unknown; reason?: string; result: string; ip?: string; requestId?: string; meta?: unknown };
export type Ticket = { id: string; userId: string; subject: string; category: string; status: string; messages: { from: string; fromType: string; text: string; at: string }[]; createdAt: string; updatedAt: string; user: { name: string; role: string; accountStatus: string } | null };
