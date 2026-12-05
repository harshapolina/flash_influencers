# Orbitly admin panel: operations runbook

The admin console is a separate page (`/admin.html`) talking to `/api/admin`. Brands and creators
can't use the marketplace until an admin approves their application **and** their account is active.
The server enforces this on every request; the app's screens only reflect it.

## 1. Configure secrets (production)

Set these in the server environment, never in the repo or the frontend build:

| Variable | Purpose |
|---|---|
| `ADMIN_JWT_SECRET` | Signs admin access tokens. 32+ random characters. |
| `AUDIT_HMAC_KEY` | Seals audit records so tampering is detectable. 32+ random characters. **Never rotate without a plan**: old records stop verifying. |
| `DOCUMENT_ENCRYPTION_KEY` | AES-256 key (base64, 32 bytes) for uploaded documents. Losing it makes every stored document unreadable. |
| `DOCUMENT_STORAGE_DIR` | Private directory for encrypted files (back it up together with the database). |
| `CLAMAV_HOST` | `host:port` of a clamd daemon. Without it, production uploads stay quarantined. |
| `CORS_ORIGINS` | Comma-separated allowed browser origins. |
| `TRUST_PROXY` | `true` only behind a trusted reverse proxy. |
| `ADMIN_APP_URL` / `USER_APP_URL` | Used in invitation and notification links. |

In production (`NODE_ENV=production`) the server refuses to start if a signing secret is missing or
short. Without `DOCUMENT_ENCRYPTION_KEY` it starts but refuses uploads.
Demo login and the seed creator catalogue are off in production.

## 2. Create the first super admin

There are no default credentials. On the server:

```bash
npm --prefix server run admin:bootstrap -- --email you@company.com --name "Your Name"
```

It prints a one-time invitation link (72 hours). Open it, set a password (12+ characters, mixed),
sign in, and enrol an authenticator app. Save the recovery codes. The script refuses to run once an
active super admin exists; invite everyone else from **Admins & roles**.

## 3. Migrate existing accounts

Accounts created before this release have no review status, so they are **locked out of the
marketplace until the migration runs** (deny by default).

```bash
npm --prefix server run migrate:access -- --dry-run      # shows the plan, writes nothing
npm --prefix server run migrate:access -- --confirm      # onboarded users → pending review, others → draft
npm --prefix server run migrate:access -- --confirm --grandfather   # onboarded users keep access (approved/active)
```

Without `--confirm` the script only reports (dry run). Run the dry run, check the counts, then confirm.
It also fills in city keys, creates application records and recomputes verification flags.
Every change is written to the audit log (`application.migrated` / `application.grandfathered`).

### Rolling back the access migration

Nothing is deleted. To undo, restore the database backup taken before `--confirm`. If you only need
to reopen access quickly, an admin can approve users from **Applications**. Unsetting
`applicationStatus`/`accountStatus` by hand puts users back into the locked state, not the old open one.

## 3b. Using the console on a phone

The Orbitly app has the same console built in. On the account picker tap **Orbitly team · Admin
console**. Sign in with the same admin email, password and authenticator code. To accept an
invitation on the phone, tap **Got an invitation? Set your password** and paste the whole link.
**Exit** goes back to the brand / influencer app. The console code is only downloaded on a phone
where someone opens it. The server gives the app shell its refresh token in the response body
(only for the app's own origins), and the app keeps it in its private storage.

## 4. Day-to-day

- **Applications**: claim, start review, request information, approve, waitlist, reject (reason
  required), escalate. Two admins acting on the same version: the second gets a conflict and must reload.
- **Overrides**: waiving a mandatory requirement needs `applications.override`; high-risk ones need a
  second admin (maker-checker) and an authenticator re-check.
- **Booking issues** (Bookings → "Issue raised · needs a decision", or the dashboard tile): when a
  brand or creator reports a problem the payment is frozen. Read the issue, then **Refund brand** or
  **Pay creator** with a written reason (needs `bookings.manage`). Both sides are notified and the
  decision is in the audit log.
- **Documents**: opened through 2-minute links tied to your session; every view and download is audited.
- **Waitlist**: capacity per role/city/category, launched cities, invitation expiry and batch size
  under *Capacity & cities*. Admissions reserve capacity atomically, so concurrent approvals can't overshoot.
- **Audit log**: append-only. *Verify integrity* re-checks every seal and the sequence for gaps.
- **Sensitive actions** (export, block, overrides, policy and role changes, admin invites) ask for a
  fresh authenticator code, valid for 5 minutes.

## 5. Known limits

- No payment provider is integrated: payment, refund and dispute metrics show "Not available".
  The finance page lists the in-app earnings ledger only.
- No SMS provider: phone verification isn't available. No GST/PAN/DigiLocker/liveness integrations:
  those documents are reviewed manually.
- MongoDB transactions are used only on a replica set; on a standalone server, critical updates rely
  on atomic version checks. Audit records are written right after the change they describe, not in
  the same transaction.
- Rate limits are per process (in memory). Run behind a shared limiter if you scale out.
- Privacy (DPDP) workflows need legal review before launch.
- Booking disputes: the old self-service "resolve" endpoint is switched off in production (either side could
  settle its own dispute). The admin console has no dispute screen yet, so disputes stay frozen until one is added.

## 6. Tests

```bash
npm --prefix server test
```

Uses a throwaway local database (`mongodb://127.0.0.1:27017/orbitly_test`, or `TEST_MONGODB_URI`).
The harness refuses any non-local or non-`_test` database.
