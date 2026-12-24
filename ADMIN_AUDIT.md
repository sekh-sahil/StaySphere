# StaySphere Admin Control Center Audit

## Architecture

The Admin Control Center remains server-rendered Express 5 and EJS. It uses Mongoose for MongoDB access and the existing `express-session` cookie/session store. Administrative routes are mounted at `/admin` and are protected in the backend by centralized permission middleware, never by hidden frontend controls alone.

## Roles and permissions

- `SUPER_ADMIN`: dashboard, user/property/booking management, role changes, permission matrix, and audit logs.
- `ADMIN`: dashboard and user/property/booking management, but cannot change roles or assign Super Admin.
- `HOST`: host-listing management only.
- `USER`: public and account features; no administrative permissions.
- `BLOCKED`: denied protected access and login.

Public registration always creates a `USER`. Existing ownership from `Home.ownerId` is eligible to be inferred as `HOST` by the dry-run migration. A Super Admin is created only with the CLI script against an existing account.

## Migration strategy

Run `npm run rbac:migrate` first. It prints a no-write report of missing role/status fields and inferred host eligibility. After review, run `npm run rbac:migrate:apply`. It fills only missing fields and sets missing status to `ACTIVE`; it does not overwrite recognized roles or statuses.

The existing `one user` observed before implementation now passes the same migration as legacy records. The migration does not assign the ownerless legacy property to a host.

## Files changed

- `Models/user.js`
- `Models/adminAudit.js`
- `utils/auth.js`
- `utils/adminAudit.js`
- `controller/authController.js`
- `controller/adminController.js`
- `routers/adminRouter.js`
- `routers/hostRouter.js`
- `app.js`
- `scripts/migrate-rbac.js`
- `scripts/create-super-admin.js`
- `views/admin/` (dashboard, users, properties, bookings, permissions, audit, shell, pagination)
- `views/partials/nav-items.ejs`
- `public/home.css`
- `utils/homeSearch.js`
- `controller/storeController.js`
- `views/store/home-list.ejs`
- `public/app.js`
- `test/homeSearch.test.js`
- `test/rbac.test.js`
- `test/createSuperAdmin.test.js`
- `package.json`
- `BACKEND_AUDIT.md`
- `README.md`

## Security measures

- Central deny-by-default `ROLE_PERMISSIONS` map.
- Every `/admin` route has backend permission middleware.
- Blocked accounts are denied login and live protected requests.
- Existing account IDs only are accepted by the Super Admin bootstrap; public registration cannot create Super Admin.
- Self role escalation is prohibited.
- SUPER_ADMIN assignment is restricted to an existing Super Admin.
- The last active Super Admin is protected against demotion/blocking.
- Property removal rejects homes with upcoming or active confirmed bookings.
- Booking cancellation is transactional where supported and releases only that booking's night locks.
- Administrative actions are append-only audit records containing actor, role, action, target, and safe details.
- Audit, session, role, and status records never store passwords, raw tokens, or secrets.
- Existing CSRF, Helmet, secure session, and owner-ID checks remain in place.

## Test results

- `npm test`: **24 passed, 0 failed, 0 skipped**.
- `npm test` after interactive Super Admin bootstrap update: **27 passed, 0 failed, 0 skipped**.
- JavaScript syntax: **PASS**.
- EJS templates: **28 compiled, 0 failed**.
- Local smoke checks: `/health`, `/`, `/homes`, `/login`, search API returned `200`; direct unauthenticated `/admin*` routes redirected `302`.
- RBAC dry-run migration: **PASS**; 2 legacy users inspected, 2 missing roles, 2 missing statuses.
- No database write migration was applied.

## Remaining limitations

- The first Super Admin must be bootstrapped by the CLI against an existing account.
- Production role/status migration must be run and reviewed explicitly; this implementation does not auto-promote an account.
- Property approval/rejection workflow was not enabled because no compatible workflow or status field existed.
- MongoDB standalone deployments may not support transactions for the cancellation lock cleanup; the code detects the transaction outcome and remains fail-safe rather than deleting history.
- Full browser automation and mobile viewport testing require the Computer Use tooling and should be performed against the running app before deployment.
