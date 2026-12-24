# StaySphere Render Deployment Runbook

## Status and verified baseline

- No deployment or production configuration changes have been made.
- No application users, properties, bookings, or favourites were created, changed, or deleted during this preparation.
- The current local `mongodb+srv` configuration connects to the existing database named `test`. This is the database to preserve if it is the intended production dataset; do not change its database path to provision a replacement.
- Read-only inventory: 2 users (1 active `SUPER_ADMIN`, 1 active `USER`), 1 property, 0 bookings, and 0 records in either `favourites` or `visitorfavourites`.
- Existing indexes were inspected and match the indexes declared by the current Mongoose models. Startup calls `Model.init()` and creates/ensures these indexes plus the `sessions.expires` TTL index. The app identity therefore needs `createIndex` permission. No document migration is required based on the current inventory.
- The local machine can reach MongoDB, but Render egress allowlisting and Atlas user permissions have not been independently verified. Do not treat local connectivity as proof that Render can connect.
- The current local process is development mode. Production SMTP values and `APP_BASE_URL` are absent. Production HTTPS cookies and email delivery are therefore not verified.
- The application has an active Super Admin role in MongoDB. Its password and ability to log in were not tested.
- The database URI and credential values are intentionally not recorded here.

## Before configuring Render

1. Confirm that the existing database selected by the current connection is the dataset intended to serve production. Do not change the URI's database path and do not create a replacement database.
2. Verify in Atlas that the application database user is limited to `readWrite` on this existing database. The app performs ordinary application writes and ensures indexes during startup; it does not need Atlas project-admin or `readWriteAnyDatabase` permissions.
3. In the Render service details, open **Connect → Outbound** and obtain that service's egress IP ranges. Add only those ranges to the Atlas project's Network Access list. Prefer dedicated outbound IPs if available. Do not allow `0.0.0.0/0`. Add a trusted operator IP only when needed and remove temporary entries afterward.
4. Keep MongoDB TLS enabled. The current URI uses the `mongodb+srv` scheme, which enables TLS by default; ensure no URI option disables TLS.
5. Stop local development processes that use the production URI before enabling production traffic. Otherwise local development and Render can write to the same data.
6. Confirm the reviewed application source, lockfile, and `.gitignore` are committed and pushed. At preparation time, only `README.md` is tracked at `HEAD`; application files, tests, and `.gitignore` are untracked. Do not stage `.env` or other credentials. Review the existing README change before including it.

## Backup and recovery

### Before first production start

1. In Atlas, confirm backups are enabled for the existing cluster and review the retention/PITR window.
2. Take an on-demand snapshot immediately before the first Render start. Record the snapshot completion time and retain the Atlas snapshot/restore reference with the deployment record.
3. Do not run `mongodump` into the repository or a public/shared location. If an offline export is required by policy, store it encrypted in access-controlled backup storage and verify its integrity without printing credentials or document contents.
4. No backup was taken as part of this preparation.

### Recovery procedure

1. For an incident, stop or disable application writes first, including any local process using the same database.
2. Record the incident time and choose an Atlas snapshot/PITR point preceding the incident.
3. Do not run `mongorestore --drop`, drop collections, or overwrite the live database as a routine rollback. Database restoration is destructive and requires explicit approval.
4. Restore to a controlled recovery target when Atlas requires one; validate collection counts, the existing Super Admin role/status, representative property records, and indexes before considering a cutover.
5. Only after approval, update the Render database secret to the approved recovered target and verify `/health`. Keep the original database and snapshot untouched until recovery is confirmed.
6. For a code-only rollback, redeploy the previous application build; do not restore the database.

## Render service configuration

Create one **Web Service** for this Express/EJS application.

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check path | `/health` |
| Node version | Supported Node LTS satisfying `>=20.19.0` |
| `PORT` | Let Render supply it; do not pin a local port |

Set these values in Render's environment settings. Mark credentials as secret. Never put actual values in Git, tickets, or chat.

| Variable | Value to configure |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Existing database's connection URI, with the existing database path unchanged |
| `SESSION_SECRET` | New, unique, high-entropy secret of at least 32 characters; keep it stable between deploys |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `SMTP_HOST` | Production SMTP provider host |
| `SMTP_PORT` | `465` for implicit TLS, or `587` for STARTTLS |
| `SMTP_USER` | Provider username, when required |
| `SMTP_PASSWORD` | Provider password, when required; set together with `SMTP_USER` |
| `MAIL_FROM` | Verified sender address/name allowed by the SMTP provider |
| `APP_BASE_URL` | Exact public HTTPS Render service URL, without a path |

Do not manually set `PORT`. Generate `SESSION_SECRET` locally with a cryptographically secure random generator and paste it directly into Render; do not send or commit it. Changing it later invalidates existing sessions.

### Provider-specific checks

- **MongoDB Atlas:** reuse the existing database; restrict its DB user and network access as above. Render access remains unverified until the service is configured and can reach Atlas.
- **Cloudinary:** all three configuration variables are present in the current local environment, and the prior audit's authenticated ping succeeded. The app requests secure Cloudinary URLs. Set the intended production account's values in Render; do not copy them into files. No upload was performed during this preparation.
- **SMTP:** the current local environment has no production SMTP host/port/sender or public HTTPS base URL. Configure a verified sender and provider credentials. The mailer now uses implicit TLS on port 465 and requires STARTTLS for production ports other than 465. No email was sent during this preparation.

## Sessions and administrative access

- The app sets `trust proxy` to one hop for the Render proxy.
- With `NODE_ENV=production`, the session cookie is `httpOnly`, `sameSite=lax`, and `secure`, with a 14-day lifetime. Sessions are stored in the existing MongoDB `sessions` collection; an expiry TTL index is ensured at startup.
- The read-only database check found one active Super Admin. Before launch, the account owner should sign in using the existing account and confirm `/admin` access. Do not promote, reset, or recreate the account as part of deployment.
- Do not run `npm run rbac:migrate:apply`, `npm run admin:create-super`, or password-reset scripts. No RBAC migration is required based on the current database inspection.

## Safe launch and rollback checklist

- [ ] Confirm the existing database is the intended production dataset; keep the URI's database path unchanged.
- [ ] Commit and push the reviewed application source, lockfile, and `.gitignore`; verify `.env` and secrets are excluded.
- [ ] Confirm the Atlas snapshot is complete and its restore reference is recorded.
- [ ] Confirm the database user is scoped to the existing database and has the app-required `readWrite`/index privileges.
- [ ] Allowlist only the Render service's outbound IP ranges (or dedicated IPs); do not use `0.0.0.0/0`.
- [ ] Add all required Render variables, including production SMTP and HTTPS `APP_BASE_URL`; do not set `PORT`.
- [ ] Configure the Render build/start commands and `/health` check above.
- [ ] Start the service only after the owner approves. Do not run migration or account-promotion scripts.
- [ ] Verify `GET /health` returns HTTP 200 and `GET /` renders. Then have the existing Super Admin sign in and verify `/admin`.
- [ ] Limit initial smoke tests to read-only pages/search. Do not create/edit listings, favourites, bookings, or users against the preserved production dataset without explicit approval.
- [ ] If the app fails, roll back the code build first. Do not restore or alter MongoDB unless there is a confirmed data incident and explicit approval.

### Changes made during preparation

- Production password-reset SMTP now requires STARTTLS on non-465 ports; port 465 continues to use implicit TLS.
- Automated tests: 45 passed, 0 failed. JavaScript syntax checks passed for the changed mailer and test.
- No MongoDB migration, deployment, backup, or production-data mutation was performed.
