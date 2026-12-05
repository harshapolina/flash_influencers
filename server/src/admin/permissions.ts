/** The permission registry and the default admin roles built from it. */

export const PERMISSIONS = {
  "users.read": "View user records (masked contact details)",
  "users.read_sensitive": "See unmasked email and phone numbers",
  "users.update": "Edit permitted user fields and add notes",
  "users.suspend": "Suspend accounts",
  "users.block": "Block accounts and revoke their sessions",
  "users.restore": "Restore suspended or blocked accounts",
  "users.export": "Export user records",
  "applications.read": "View applications",
  "applications.assign": "Assign applications to reviewers",
  "applications.review": "Claim, start review, request information, escalate",
  "applications.approve": "Approve applications",
  "applications.reject": "Reject or waitlist applications",
  "applications.override": "Override verification requirements and decide escalated applications",
  "waitlist.read": "View the waitlist",
  "waitlist.manage": "Add, remove, prioritise and invite waitlisted users",
  "waitlist.admit": "Admit users from the waitlist",
  "documents.read": "Preview user documents within scope",
  "documents.verify": "Verify documents",
  "documents.reject": "Reject documents or request replacements",
  "documents.download": "Download original document files",
  "bookings.read": "View bookings",
  "bookings.manage": "Intervene in bookings",
  "campaigns.read": "View campaigns",
  "campaigns.manage": "Intervene in campaigns",
  "payments.read": "View transactions, payouts and refunds",
  "payments.refund": "Approve refunds",
  "payouts.approve": "Approve payouts",
  "support.manage": "Handle support tickets",
  "privacy.manage": "Process privacy requests (access, correction, deletion)",
  "audit.read": "Read the audit trail",
  "analytics.read": "View aggregated dashboards",
  "admins.manage": "Invite, suspend and revoke administrators",
  "roles.manage": "Create and edit admin roles",
  "settings.manage": "Change verification and waitlist policy",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function isPermission(value: string): value is Permission {
  return value in PERMISSIONS;
}

/** Actions that also need a fresh MFA code (step-up) on top of the permission. */
export const STEP_UP_ACTIONS = [
  "documents.download",
  "users.export",
  "users.block",
  "applications.override",
  "admins.manage",
  "roles.manage",
  "settings.manage",
  "privacy.manage",
] as const;

export type DefaultRole = {
  id: string;
  name: string;
  description: string;
  scope: "all" | "assigned";
  permissions: Permission[];
};

export const DEFAULT_ROLES: DefaultRole[] = [
  {
    id: "super_admin",
    name: "Super Admin",
    description: "Full platform administration. Never sees passwords, secrets or raw tokens.",
    scope: "all",
    permissions: ALL_PERMISSIONS,
  },
  {
    id: "operations_admin",
    name: "Operations Admin",
    description: "Runs approvals, the waitlist, bookings and campaigns.",
    scope: "all",
    permissions: [
      "users.read",
      "users.update",
      "users.suspend",
      "users.restore",
      "applications.read",
      "applications.assign",
      "applications.review",
      "applications.approve",
      "applications.reject",
      "waitlist.read",
      "waitlist.manage",
      "waitlist.admit",
      "documents.read",
      "bookings.read",
      "bookings.manage",
      "campaigns.read",
      "campaigns.manage",
      "support.manage",
      "analytics.read",
    ],
  },
  {
    id: "verification_officer",
    name: "Verification Officer",
    description: "Reviews documents on applications assigned to them.",
    scope: "assigned",
    permissions: [
      "users.read",
      "applications.read",
      "applications.review",
      "documents.read",
      "documents.verify",
      "documents.reject",
    ],
  },
  {
    id: "finance_admin",
    name: "Finance Admin",
    description: "Transactions, payouts, refunds and payment disputes.",
    scope: "all",
    permissions: ["users.read", "bookings.read", "payments.read", "payments.refund", "payouts.approve", "analytics.read"],
  },
  {
    id: "support_admin",
    name: "Support Admin",
    description: "Support tickets and complaints. No identity documents or full financials.",
    scope: "all",
    permissions: ["users.read", "applications.read", "bookings.read", "campaigns.read", "support.manage"],
  },
  {
    id: "analytics_admin",
    name: "Analytics Admin",
    description: "Aggregated, non-sensitive metrics.",
    scope: "all",
    permissions: ["analytics.read"],
  },
  {
    id: "read_only_admin",
    name: "Read-Only Admin",
    description: "Views users, applications and the waitlist. Cannot change anything.",
    scope: "all",
    permissions: ["users.read", "applications.read", "waitlist.read", "bookings.read", "campaigns.read", "analytics.read"],
  },
];
