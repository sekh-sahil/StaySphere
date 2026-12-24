# StaySphere backend audit

## Production-readiness audit (2026-12-24)

### Overall result

**NOT READY FOR DEPLOYMENT.** This was a read-only audit. No user, property, or booking documents were created, updated, or deleted, and nothing was deployed. The only database operations in this audit were reads; Cloudinary was checked with a read-only ping. The live `/health` endpoint returned HTTP 200 with MongoDB connected.

### Critical blockers

1. **Production environment is not configured or verified.** The current local runtime is `NODE_ENV=development`; its connected `mongodb+srv` URI selects database `test`, not a production database. The URI contains credentials (their values and host were not printed). Configure and separately validate a production Atlas database and network/database-user permissions before deployment.
2. **Password-recovery email is not configured.** `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, and `APP_BASE_URL` are absent in the current environment. The mailer rejects this configuration, so the recovery feature cannot send messages. Supply production SMTP settings and an HTTPS `APP_BASE_URL`; SMTP username/password are optional only for a server that explicitly supports unauthenticated delivery.
3. **Application files are not tracked in Git.** Across the two reachable commits, `HEAD` tracks only `README.md`; application source, package files, tests, and `.gitignore` are untracked in this worktree. A Git-based deployment would not contain the application. Commit the reviewed source and ignore rules before considering deployment. No commit was made during this audit.

### Check results

| Area | Result and evidence |
|---|---|
| MongoDB connection | `MONGODB_URI` is set and the live health endpoint reported `connected`. The current URI scheme is `mongodb+srv`; selected database is `test`. Read-only counts: 2 users, 1 property, 0 bookings. The application connects once through Mongoose and uses its default pool settings; no pool tuning was justified without concurrency/cluster-capacity data. Atlas user permissions and production network access were not independently inspected. Startup calls model/index initialization and creates the sessions TTL index, so the app identity needs the necessary index privileges at startup. |
| Cloudinary | All three Cloudinary environment variables are present. The SDK is configured for secure URLs. A read-only ping initially returned a `TypeError`; an immediate retry returned `ok`. No upload was performed in this audit. The existing property cover image returned HTTP 200 with `image/png`; the existing audit above records a prior isolated real-provider upload/retrieval/deletion verification. |
| Registration, login, logout | Code uses bcrypt cost 12, normalizes email, enforces input bounds, regenerates the session at registration/login, and destroys it at logout. Login errors are generic. Automated coverage passed; no live account flow was submitted to avoid changing users or sessions. |
| Password recovery | Reset tokens use 32 random bytes, are stored as SHA-256 hashes, expire after 30 minutes, and are consumed once; recovery/reset endpoints have per-process limits. Mail sending is blocked by the missing configuration above. Resetting a password does not invalidate already-issued sessions. |
| Super Admin / RBAC | Public registration assigns the default USER role. Permission middleware reloads role/status from MongoDB; route permissions and last-Super-Admin checks have passing unit tests. The CLI promotion requires an existing account and its hidden-input password. The last-active-Super-Admin checks are count-then-write, so concurrent block/demotion operations could race. The CLI promotion is not recorded in the AdminAudit collection. Admin audit rows store actor email and IP, with no retention policy/index observed for expiry. |
| Property create/edit/search | Host routes require `homes.manage`; edits/deletes are owner-scoped. Server-side listing validation covers title/location/description, price/rating/capacity, category, image URLs/uploads, amenities, and gallery limits. Search supports the documented filters and only public listings. No listing write was attempted. |
| Property images | Homepage and `/homes` use the shared property-card template; details render the stored gallery or cover image. Existing cover image check: HTTP 200, `image/png`. Uploads validate MIME and file signatures, allow JPEG/PNG/WebP, limit each file to 5 MB and up to nine files, and store through Cloudinary. Memory storage can buffer up to 45 MB per request, before accounting for concurrent uploads. |
| Favourites and bookings | Favourites are scoped by visitor/account owner key and have a unique owner/property index. Bookings are session/account scoped and clearly marked demo; no payment is collected. Booking and favourite automated tests passed. No live writes were performed. |
| Availability/cancellation | Booking creation checks confirmed-booking date overlap and inserts unique per-home/per-night locks to prevent races. User cancellation is limited to 48 hours before check-in, but updates booking status and removes locks as separate operations (unlike the admin cancellation transaction), so an interrupted cleanup can leave stale locks. The current database has no bookings, so occupied-date behavior was not verified against live records. Admin cancellation uses a MongoDB transaction and therefore requires a replica-set deployment. |
| Sessions/cookies/HTTPS | Sessions use MongoDB storage, `httpOnly`, `sameSite=lax`, a 14-day lifetime, and `secure` when `NODE_ENV=production`; the app trusts one proxy hop. The current server is in development mode, so production HTTPS cookie behavior was not exercised on this live instance. Validate the proxy count and cookies on the chosen host. |
| CSRF, Helmet, rate limits, validation | A session-bound random token is checked on POST requests; Helmet/CSP is enabled. Login is limited to 10 attempts per IP per 15 minutes; recovery and reset have separate limits. The in-memory limiters are per process, and registration has no rate limiter. Multipart parsing occurs before global CSRF validation for host uploads, after authentication; the 45 MB/request memory ceiling makes concurrency limits important. |
| Environment/secrets | `SESSION_SECRET` is present and meets the 32-character minimum; Cloudinary variables are present. Current `NODE_ENV` is development. `.env` is ignored in this worktree, but the ignore file itself is untracked. A common-credential-pattern scan of both reachable Git commits found no matches; only `README.md` is tracked at HEAD. The tracked README also contains a personal account email in its Super Admin CLI example; replace it with a placeholder before public use. This does not certify secrets in untracked files or future commits. |
| Error handling/logging | Errors reach a generic 500 page and logs avoid printing full request bodies or credential values. Logs are console-only and generally record error name/code without stack, request ID, centralized retention, or alerting. No graceful shutdown handler is present. Add host log/alert retention and graceful shutdown before operating at scale. |
| Production start | `npm start` is `node app.js`; package engine is `>=20.19.0`. Runtime here is Node `v25.2.1`, npm `11.6.2`. The already-running local service passed `/health`; a second `npm start` was not launched to avoid starting another process against the connected database. Use a supported Node LTS release for hosting. |
| Documentation consistency | README says homepage search requires an Atlas Search index named `staysphere_home_autocomplete`, but the current search pipeline uses escaped case-insensitive `$regex` matches and has no `$search` stage. Reconcile this deployment guidance with the implementation; do not create an index based solely on the current README claim. The Admin dashboard also counts `PENDING` properties although the Home schema only permits `PUBLISHED`/`UNPUBLISHED`, so that pending count cannot reflect a supported state. |
| Automated checks | `npm test`: **44 passed, 0 failed, 0 skipped** (3.12 s). JavaScript syntax: **54 files passed**. EJS compilation: **30 templates passed**. `npm audit` and `npm audit --omit=dev`: **0 vulnerabilities**. Tests use mocks/fakes for external/database flows; no live write flow was run. |

### Recommended hosting configuration

- Use one Render **Web Service** for the Express/EJS app; build with `npm ci`, start with `npm start`, and configure `/health` as the health check. Use a supported Node LTS version meeting `>=20.19.0`; Render supplies `PORT`.
- Use a distinct production MongoDB Atlas database on a replica set, with a dedicated least-privilege app user, required index privileges, and network access limited to the deployed service. Do not reuse the current `test` database. Keep Mongoose defaults until real pool wait/latency/connection metrics justify tuning.
- Configure secrets in the host environment, not Git: production `MONGODB_URI`, a unique random `SESSION_SECRET` of at least 32 characters, Cloudinary credentials, SMTP settings, `NODE_ENV=production`, and `APP_BASE_URL=https://<service-domain>`. Verify actual SMTP delivery and HTTPS cookies before traffic.
- Start with one app instance while the rate limiter is process-local. Before scaling horizontally, move login/recovery rate-limit state to a shared store. Keep the existing Mongo-backed session store.
- Do not configure a separate Vercel frontend; this project is server-rendered and should remain a single web service unless deliberately re-architected.

## Property search verification and changes (2026-12-24)

The reported Jaipur result is caused by the configured MongoDB data, not a city-query case-sensitivity bug: the database contains exactly one property, `Best Home`, whose stored `location` is `Gu`. It has no city/address fields and there is no Jaipur property to return. The record's price and rating are legacy strings; the search pipeline already converts these values for filtering/sorting. No property or booking data was created or changed.

Read-only searches against the existing database returned:

| Search | Actual result |
|---|---|
| No filters | 1 property: Best Home (`Gu`), ₹8,999 |
| `Jaipur` | 0 properties |
| Partial, case-insensitive `gU` | 1 property |
| Combined `GU`, Home, 2 guests, ₹8,000–₹9,000 | 1 property |
| Nonexistent location | 0 properties |
| `Gu`, check-in 2030-01-10, check-out 2030-01-12 | 1 available property; there are no booking records in this database |

No second city or occupied booking date is present in the existing records, and one property is not enough to exercise multiple result pages or compare sort order across homes. These cases cannot be verified against live records without inventing or changing data. Focused tests verify confirmed-booking date-overlap filtering, sort-stage construction, pagination, and out-of-range page clamping.

Search updates: added matching against a `title` field alongside `houseName`, returned a paginated API response and clamped out-of-range page requests, supported pagination from the homepage's live results, added a working homepage clear-filters button, normalized legacy guest capacity and result-card location/title/image fields, and added guest counts plus detail/booking links to server-rendered property cards.

Verification after these changes: `npm test` **43 passed, 0 failed**; JavaScript syntax **53 files passed**; EJS compilation **30 templates passed**. The live `/homes?q=Jaipur` page rendered the expected empty state, `/homes?q=Gu` showed the actual property with guest capacity and detail/booking links, and homepage live search returned the same property. No deployment was performed.

## India destination autocomplete (2026-12-24)

Added a local, de-duplicated list of the requested Indian destinations with case-insensitive substring suggestions. Both the homepage search and `/homes` form support selecting a suggestion, keyboard navigation, arbitrary typed cities, and a clear-location action. A destination selection continues through the existing MongoDB property query; it never creates a listing or treats a suggestion itself as a result. Other search filters are retained when clearing or selecting a location.

Verification: browser autocomplete showed `Delhi` for `DEL` and `Mumbai` for `MUM`; selecting a suggestion searched the property collection and correctly showed no Mumbai homes. On `/homes?category=Home`, selecting Delhi retained the category filter and returned zero results; clearing only the location retained `Home` and returned the existing property. Read-only MongoDB checks returned zero for Delhi, Jaipur, Mumbai, and Guwahati, and one real `Best Home` match for the stored location `Gu`. Thus no selected suggested city currently has a matching full-city listing, but the arbitrary existing `Gu` location still returns its actual record.

`npm test`: **44 passed, 0 failed**; JavaScript syntax: **54 files passed**; EJS compilation: **30 templates passed**. No property or booking records were changed, and no deployment was performed.

## Scope and result

Audited the existing Express 5, EJS, Mongoose application and its live local server. The application uses server-rendered pages and same-origin form/JSON requests; it is not a separate frontend/API deployment. Write-flow testing ran against a new, empty, uniquely named MongoDB database on the configured cluster; that database was dropped after testing. No property, user, favourite, or booking CRUD operation was run against the configured application database.

The application backend is **integration-tested on isolated records, but not production-certified**. Authentication, property CRUD, favourites, bookings, authorization, security headers, and mocked Cloudinary controller flows were exercised end to end. During this continuation, real Cloudinary SDK configuration, authentication, upload, URL retrieval, partial-upload rollback, and deletion were also verified using a uniquely named test folder and test-only database collection. No credentials were printed.

## Server, dependencies, and configuration

- Node.js `v25.2.1`; npm `11.6.2`.
- The npm cache was moved from the unavailable `D:\.npm-cache` location to the writable `C:\Users\rahul\AppData\Local\npm-cache`; the configured cache and npm registry were verified.
- The project loads `.env` from the project root and fails startup with a clear message when `MONGODB_URI` or a sufficiently long `SESSION_SECRET` is absent. The local MongoDB URI is present but is not recorded here.
- `PORT` defaults to `5000`; startup connects Mongoose, initializes model indexes, and starts listening only after connection/index initialization succeeds.
- Nodemon runs `node app.js` once; its configuration does not add a duplicate app argument.
- `npm audit`: **0 vulnerabilities**.
- `npm test` (manual run reported by the project owner on 2026-12-24): **22 tests passed, 0 failed, 0 skipped; duration: 923.1431 ms**. This supersedes the earlier 17-test result.
- `npm test` (independent rerun during this continuation): **22 passed, 0 failed, 0 skipped; duration: 1281.5699 ms**.
- `npm test` (Admin Control Center and search continuation rerun): **24 passed, 0 failed, 0 skipped; duration: 1576.14 ms**.
- `npm test` after secure interactive Super Admin bootstrap update: **27 passed, 0 failed, 0 skipped; duration: 1367.858 ms**.
- `npm test` after password recovery implementation: **33 passed, 0 failed, 0 skipped; duration: 2303.0006 ms**. Recovery email tests used an injected local mock transport; no SMTP service was contacted.
- Continuation checks: **JavaScript syntax passed; all 19 EJS templates compiled**. No application database or Cloudinary provider was contacted by these checks.
- Syntax check: **33 JavaScript files passed**. EJS compile and CSS parse: **19 templates and stylesheet passed**.
- Login POSTs are limited to 10 attempts per IP per 15-minute window. The 11th attempt receives HTTP 429; standard rate-limit headers are enabled.
- Helmet adds a same-origin CSP, HSTS, `X-Content-Type-Options`, frame restrictions, and other standard headers. CSP allows local scripts/styles, Google Fonts, HTTPS property images, and data images.
- `/health` returned HTTP 200 with database state `connected`.
- This is an EJS/server-rendered app. Same-origin requests do not require CORS. Vercel would require a deliberate frontend/API split; Render is the current architectural fit.

## Endpoint inventory and safe live checks

There are **25 declared endpoint/method combinations**: 13 GET and 12 POST. No PUT, PATCH, or DELETE HTTP routes are declared; property updates/deletes use POST forms.

All rows below were requested against the live server. For POST requests, the request intentionally omitted a CSRF token and authentication; the status verifies only that the guard blocks the request before a write handler. It does **not** verify the operation itself.

| Method and route | Expected safe check | Actual result | Result |
|---|---|---|---|
| GET `/` | Public page, 200 | 200 | Pass |
| GET `/homes` | Public page, 200 | 200 | Pass |
| GET `/homes/:homeId` | Existing property details, 200 | 200 | Pass |
| GET `/bookings` | Session-scoped trips page, 200 | 200 | Pass |
| GET `/homes/:homeId/reserve` | Existing property reservation page, 200 | 200 | Pass |
| GET `/favourites` | Session-scoped favourites page, 200 | 200 | Pass |
| GET `/register` | Public registration form, 200 | 200 | Pass |
| GET `/login` | Public login form, 200 | 200 | Pass |
| GET `/profile` | Redirect unauthenticated visitor to login | 302 → `/login` | Pass |
| GET `/host/add-home` | Redirect unauthenticated visitor to login | 302 → `/login` | Pass |
| GET `/host/host-home-list` | Redirect unauthenticated visitor to login | 302 → `/login` | Pass |
| GET `/host/edit-home/:homeId` | Redirect unauthenticated visitor to login | 302 → `/login` | Pass |
| GET `/health` | Connected database health, 200 | 200, connected | Pass |
| POST `/register` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/login` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/logout` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/profile` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/bookings` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/bookings/:bookingId/cancel` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/favourites/toggle` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/favourites/add` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/favourites/remove/:homeId` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/host/add-home` | Redirect unauthenticated visitor to login | 302 → `/login` | Pass — guard only |
| POST `/host/delete-home/:homeId` | Reject missing CSRF token before handler | 403 | Pass — guard only |
| POST `/host/edit-home` | Redirect unauthenticated visitor to login | 302 → `/login` | Pass — guard only |

`/signup` is not a declared route and returned 404; the implemented registration route is `/register`.

### Isolated-database write-flow results

The following operations were then exercised through the Express routes against the disposable test database (not the application database). Form submissions used valid session cookies and CSRF tokens.

| Flow | Actual result | Result |
|---|---|---|
| Register two distinct accounts and verify bcrypt password hash | HTTP 302 after each registration; both users persisted in test DB | Pass |
| Login, logout, protected profile redirect, session regeneration | HTTP 302 for login/logout; profile 200 when signed in and 302 after logout | Pass |
| Create property, read listing/details, edit property | HTTP 302 writes; rendered list/details showed new data | Pass |
| Cross-account property edit page and delete attempt | Redirected; original test listing remained unchanged | Pass |
| Add/toggle/remove favourite, duplicate add, account isolation | JSON toggle returned `saved:true` then `saved:false`; repeated add persisted one row | Pass |
| Create booking, read trip history and verify total | HTTP 302; two nights, expected total, `demo` payment status persisted | Pass |
| Overlapping booking and cross-account cancellation attempt | Redirected; original confirmed booking remained the only booking | Pass |
| Owner cancellation and lock release | HTTP 302; booking became cancelled and its booking-night locks were removed | Pass |
| Multipart image upload through listing form | HTTP 302; Cloudinary URL/public ID saved and rendered (provider mocked) | Pass — mock only |
| Delete uploaded listing and image asset | HTTP 302; test listing/favourite removed and mocked provider `destroy` called | Pass — mock only |
| Delete listing with cancelled booking history | HTTP 302; listing removed, booking snapshot retained | Pass |
| Login rate-limit boundary | After ten prior login attempts, next attempt returned HTTP 429 | Pass |
| Serve same-origin frontend CSS and JavaScript | HTTP 200 for `/home.css` and `/app.js` | Pass |
| Dedicated POST `/favourites/remove/:homeId` | HTTP 302; favourite record removed | Pass |
| Cross-account POST `/host/edit-home` | Redirected; stored title unchanged | Pass |
| Cancellation inside the 48-hour cutoff | HTTP 302; reservation remained confirmed | Pass |

### Real Cloudinary provider verification (2026-12-24)

These are real provider results, separate from the mocked Cloudinary rows above. The three Cloudinary variables were checked for presence without displaying their values; the SDK reported each configured and an authenticated Cloudinary ping returned `ok`.

The initial attempt to use a separately named scratch database was denied by the configured MongoDB role (MongoDB error code `8000`). Its listing write was scoped to the scratch database, not the configured application database; the unique Cloudinary folder used for that attempt contained zero assets afterward. Following the user's allowance for isolated test records, the successful verification used a fresh, uniquely named collection in the URI-selected database. It checked that the collection did not already exist before insertion and did not read or write any existing application data collection (`homes`, `users`, `bookings`, `bookingnights`, or `visitorfavourites`).

| Verification | Actual result | Result |
|---|---|---|
| Cloudinary SDK configuration and authenticated ping | All three configuration values present; ping returned `ok` | Pass — real provider |
| Upload test image | Application `uploadImages` helper uploaded a 1×1 PNG under a unique `staysphere-test/<run-id>/successful-upload/` path; Cloudinary returned HTTPS URL and public ID | Pass — real provider |
| Persist and retrieve URL/public ID | Both values stored in and read back from the new test-only collection; retrieved values matched the provider response | Pass — isolated MongoDB record |
| Retrieve image | Secure URL returned HTTP 200, image content type, and a non-empty response body | Pass — real provider |
| Failed upload and rollback | First image uploaded for real, second upload failed by simulation; application controller displayed its upload error, did not call `Home.create`, and the partial asset's real Cloudinary destroy result was `ok`; no failed-upload test record existed | Pass — first upload/rollback real, failure injected |
| Delete successful test asset | Application `removeUploadedImages` helper called Cloudinary; provider destroy result was `ok` | Pass — real provider |
| Clean test record | Exact test record deleted; follow-up query returned zero records | Pass — isolated MongoDB record |
| Data preservation | No existing application collection was changed; no database was dropped; the dedicated verification collection is empty and intentionally retained | Pass |

## Database verification and data preservation

In the earlier inventory, the configured MongoDB database was checked without printing its URI or reading document contents; collection names, document counts, and index definitions were inspected. During the Cloudinary continuation, only the newly created test record described above was read. The application collection counts below are from the earlier inventory:

| Collection | Documents |
|---|---:|
| `homes` | 1 |
| `users` | 1 |
| `bookings` | 0 |
| `bookingnights` | 0 |
| `visitorfavourites` | 0 |

Other collections present in the database were left untouched. Existing indexes include the unique normalized user email index, owner-scoped unique favourite index, unique property/date booking-night index, and booking lookup indexes. The booking-night unique index provides a second overlap/race guard alongside the confirmed-booking overlap query.

**Session side effect disclosure from the prior route smoke test:** the live app initializes CSRF/session state on page requests. The `sessions` collection count was 11 at the first inventory and 40 at the final inventory, an increase of 29 while those probes were being run. Anonymous page requests create session records; the collection has an expiry TTL index and the application uses a 14-day session lifetime. The individual session IDs were not captured, so they were not deleted because deleting records without unambiguous identification could affect a real session. The current write-flow suite used only the isolated database and did not add records to the application database.

Before/after snapshots of the application database matched for the `homes`, `users`, `bookings`, `bookingnights`, and `visitorfavourites` counts and a SHA-256 fingerprint of existing home image references. The existing relative image reference returned HTTP 200 from the local static server.

**Cloudinary verification side effect disclosure:** a uniquely named `cloudinary_verification_<run-id>` collection was created in the URI-selected database after the new-database attempt was denied. The collection was confirmed absent beforehand. Its one test record was deleted and a follow-up count was zero. The empty collection was left in place; no database or existing application collection was dropped, reset, or modified. The uniquely named Cloudinary test asset and the simulated-failure partial asset were both confirmed deleted by Cloudinary (`result: "ok"`).

## Implementation and security review

### Verified in code or focused tests

- Passwords are hashed with bcrypt; successful login/registration regenerates the session ID. Registration, login, logout, and protected profile behavior passed isolated-database integration checks.
- Session cookies are `httpOnly`, `sameSite=lax`, and secure in production. CSRF tokens are checked on POST requests. A test running in production mode behind a simulated HTTPS proxy confirmed these cookie attributes.
- Helmet headers and the configured CSP were asserted in production mode. Static app CSS/JS and same-origin server-rendered flows returned successfully.
- Host routes require authentication; property edit/delete queries include the authenticated owner ID.
- Bookings and favourites are scoped by a per-user or per-visitor session owner key. Guest sessions can reserve and retain their own trips; authenticated bookings also store the user ID.
- Profile routes only read/update the authenticated user's record; focused controller/rule tests passed.
- Search terms are escaped before regex construction; form fields have server-side bounds/validation.
- Booking date/guest validation, overlap checks, booking lock indexes, and unique favourite index have focused test coverage.
- Image upload code enforces JPEG/PNG/WebP MIME and file signatures, a 5 MB per-file limit, one cover plus eight gallery images, and streams buffers to Cloudinary. URL-based listing images remain supported.
- Listing deletion is owner-checked, blocked by upcoming bookings, retains booking history, and attempts Cloudinary cleanup only when references/history allow it.
- Booking records are marked `paymentStatus: "demo"`; no real payment integration is represented.
- Mongoose's deprecated `new: true` update option was replaced with `returnDocument: "after"`; the regression test was updated.

### Findings / limitations

1. **Cloudinary provider verification is limited to the controlled smoke test above.** A real 1×1 PNG upload, HTTPS retrieval, partial-upload rollback, and deletion succeeded. Production-scale uploads, transformations, and provider behavior under network/API failures beyond the injected second-upload failure were not tested. No credential values are recorded.
2. **Login rate-limit storage is per process.** It is effective for a single Render instance; multiple instances need a shared rate-limit store to enforce a cluster-wide limit.
3. **Real production HTTPS/proxy deployment was not performed.** Cookie security was tested with `NODE_ENV=production` and a simulated `X-Forwarded-Proto: https`; Render dashboard/proxy behavior still needs deployment validation.
4. **The previous route-smoke test created anonymous session records** as described above. They expire through the existing TTL index; none were deleted.
5. **Vercel remains unconfigured.** The current EJS frontend is served by Express, so the supported deployment is one Render web service. A separate Vercel frontend requires an intentional architecture split.

## Files and changes

**Real Cloudinary verification continuation:** only this audit document was modified; no application source, configuration, or existing application collection was changed.

Changes made for the earlier audit continuation:

- Security: `app.js`, `routers/authRouter.js`, `utils/authRateLimiter.js`, `test/authRateLimiter.test.js`.
- Mongoose deprecation warning fix: `controller/authController.js`, `controller/hostController.js`, `test/profileController.test.js`.
- Documentation: `README.md`, `BACKEND_AUDIT.md`.

Earlier task-sequence changes also include:

- Configuration/security: `.env.example`, `.gitignore`, `nodemon.json`, `package.json`, `package-lock.json`.
- Server/routes and logic: `app.js`, `routers/authRouter.js`, `controller/authController.js`, `controller/hostController.js`, `Models/home.js`.
- Image upload: `utils/cloudinaryStorage.js`, `utils/listingImageUpload.js`, `views/host/edit-home.ejs`.
- Profile: `utils/profileRules.js`, `views/auth/profile.ejs`.
- Tests and setup documentation: `test/cloudinaryStorage.test.js`, `test/listingImageUpload.test.js`, `test/profileController.test.js`, `test/profileRules.test.js`, `README.md`.

The local `.env` contains private configuration and is ignored by Git. Do not add it to source control.

## Recommended next steps to finish verification

1. For stronger release confidence, repeat the Cloudinary check with representative production image sizes and any transformations used by the app; the minimal real-provider smoke test passed, while the rest of the upload behavior remains unit/mocked coverage.
2. Use a shared rate-limit store if deploying more than one Express instance.
3. Validate HTTPS cookies, CSP, health checks, and Atlas connectivity in Render before production traffic.
4. Do not configure Vercel until the server-rendered frontend/API architecture is intentionally split.

## Admin property management and guest search (2026-12-24)

Implemented the requested additive admin property-management and guest-search upgrade. No deployment was performed. No MongoDB documents, indexes, user roles, booking records, favourites, or Cloudinary assets were created, changed, or deleted during implementation or validation. Controller tests stub property writes and Cloudinary calls.

### Changes

- Added `/admin/properties/new`, `POST /admin/properties`, `/admin/properties/:homeId/edit`, and `POST /admin/properties/:homeId/edit`. Existing `/admin/properties`, details, visibility, and safe-removal routes remain protected by `properties.manage`.
- `properties.manage` is granted only to `ADMIN` and `SUPER_ADMIN`. `HOST` retains a read-only own-properties dashboard permission; host create/edit/delete direct routes return HTTP 403. The old host add/edit endpoints redirect administrators to the central admin form and do not write properties.
- Added allowlisted property input validation for name, location, full address, description, supported/custom category, INR price, guest capacity, bedroom/bathroom counts, amenities, house rules, check-in/out information, and Draft/Published/Unpublished status. Newly created properties do not receive a synthetic rating.
- New properties require one to nine validated image uploads. They are uploaded through the existing Cloudinary helper, and secure URLs/public IDs are saved in the property's existing image fields. If the property save fails, uploaded Cloudinary assets are cleaned up. The admin edit form supports image previews, removal, and image ordering; cleanup avoids deleting Cloudinary assets referenced by other properties.
- Added optional `address`, `bedrooms`, `bathrooms`, `houseRules`, `checkInInfo`, `checkOutInfo`, `createdAt`, and `updatedAt` fields, made `rating` optional, and added `DRAFT` to the property status enum. No migration or index change is required; existing documents remain valid and are not rewritten.
- Expanded admin property filtering/sorting/pagination and added property details. Search accepts custom categories, adds newest-first sorting, and excludes draft/unpublished records. Date availability also checks existing confirmed bookings and per-night booking locks. New published admin listings enter the existing MongoDB search query directly.
- Property cards/details and the reservation page use secure Cloudinary image assets when available and show a bundled fallback for missing/broken images. Guest detail pages include the additional saved property facts.

### Files changed

- Admin property workflows and RBAC: `controller/adminPropertyController.js` (new), `controller/adminController.js`, `routers/adminRouter.js`, `routers/hostRouter.js`, `utils/auth.js`.
- Property data and validation: `Models/home.js`, `utils/adminPropertyInput.js` (new), `utils/propertyCategories.js` (new).
- Upload/security integration: `app.js`, `utils/listingImageUpload.js`.
- Search, availability, and images: `controller/storeController.js`, `controller/bookingController.js`, `utils/homeSearch.js`, `utils/homeImages.js`, `public/app.js`, `public/home.css`, `public/images/property-placeholder.svg`.
- EJS views: `views/admin/properties.ejs`, `views/admin/property-form.ejs` (new), `views/admin/property-details.ejs` (new), `views/admin/_shell-start.ejs`, `views/admin/dashboard.ejs`, `views/host/host-home-list.ejs`, `views/partials/nav-items.ejs`, `views/partials/home-card.ejs`, `views/store/index.ejs`, `views/store/home-list.ejs`, `views/store/home-detail.ejs`, `views/store/reserve.ejs`.
- Tests: `test/adminPropertyController.test.js` (new), `test/adminPropertyInput.test.js` (new), `test/rbac.test.js`, `test/homeSearch.test.js`.

### Verification

| Check | Result |
|---|---|
| `npm test` | **55 passed, 0 failed, 0 skipped** |
| JavaScript syntax | **61 files passed** |
| EJS compilation | **32 templates passed** |
| Property authorization | Middleware tests allow `ADMIN`/`SUPER_ADMIN`; deny `HOST`/`USER` with HTTP 403 |
| Property create/edit and image rollback | Isolated controller tests use stubbed Mongoose writes and Cloudinary; no real listing or image was created |
| Existing database | Read-only inventory: 2 users (1 active `SUPER_ADMIN`, 1 active `USER`), 1 property, 0 bookings, 0 favourites |
| Actual property/image | `Best Home`, location `Gu`, price stored as string `8999`, legacy category defaults to `Home`, capacity defaults to 2, rating stored as `5`, local image `/images/image3.png`; no Cloudinary assets or additional gallery images |
| Live query results | Kolkata: 0; Guwahati: 0; `Gu`: 1 real property; `Best Home`: 1; no filters: 1 |

### Remaining limitations

- The existing property has no Cloudinary assets, address/city field, bedrooms, bathrooms, or extra gallery images. Its current local cover image is present and not a Cloudinary URL. No property or image was edited to manufacture those values. Real Cloudinary display and multi-image gallery rendering therefore remain unverified against an existing property record, although the existing provider/helper tests and mocked property-controller coverage pass.
- No authenticated browser session for the Super Admin or ADMIN was used; role enforcement was verified with middleware tests. No end-to-end Cloudinary upload or property-management write was run against the connected database.
- Per the user's choice to preserve the existing booking experience, anonymous bookings remain session/`ownerKey`-based; this task did not make login mandatory or otherwise change booking routes.
- The project continues to treat legacy homes without `listingStatus` as published for backward compatibility. New admin-created homes default to Draft, and only explicit Published homes (plus legacy records) appear publicly.

## Manual Admin property-management verification (2026-12-24)

The local application was already running as `node app.js` on port 5000 and was reused; no duplicate production-like app was started. Manual UI checks used a separate isolated form-preview server with a synthetic admin role and the real EJS templates/static assets. That server was stopped after verification. No create/update form was submitted.

### Results

- **Existing Super Admin account:** the account's role/status was present in the prior read-only inventory, but its actual login could not be exercised: the shared browser had no authenticated session, and direct `/admin` redirected to `/login`. No password or credentials were requested. An isolated HTTP route check with a synthetic `SUPER_ADMIN` role rendered the dashboard template and returned 200; this verifies role authorization and route behavior, not the existing account's credentials.
- **Admin controls:** isolated HTTP checks returned 200 for both `ADMIN` and `SUPER_ADMIN` on `/admin/properties` and `/admin/properties/new`. The Add New Home link appeared in the property list for both roles.
- **Host/User access:** actual Express routers, permission middleware, and multipart guard order were exercised over HTTP with isolated role fixtures. `HOST` and `USER` each received **403** for `GET /admin/properties/new`, `POST /admin/properties`, `GET /host/add-home`, and `POST /host/add-home`. Neither unauthorized POST reached the property-create handler.
- **403 correction:** this manual route check found that `res.status(403).redirect("/")` produced HTTP 302 in Express. Changed it to `res.redirect(403, "/")` and updated the RBAC test double to model Express redirect status behavior. After the fix, the isolated HTTP checks returned 403 as required.
- **Creation form:** the rendered form includes property name, city/location, address, description, category/custom category, nightly price, guest capacity, bedrooms, bathrooms, status, amenities, house rules, check-in, and check-out fields. Browser checks confirmed required-field validation fails when blank, succeeds for an in-memory valid form without submission, and selecting “Other” exposes and requires the custom category field.
- **Image selection:** browser-only selection of two existing local project images created two previews and allowed image reordering. The existing files were not uploaded or saved. Server-side tests verify accepted image signatures, file limits/types, input validation, Cloudinary rollback, and no create call for invalid or unauthorized requests.
- **Cloudinary:** all three required Cloudinary environment variables are present in the local environment (`.env` exists). Only boolean presence was inspected; values were not printed. No Cloudinary API request/upload/delete was made in this manual run.
- **Search and listing visibility:** the public guest-search page returned the actual existing “Best Home” record for `Gu`; the actual details page rendered its title, location, price, rating, local photo, and Book Now URL `/homes/69c7980891335d5a7d65a946/reserve`. Search code/tests include `PUBLISHED` homes and legacy homes without a status, while excluding Draft/Unpublished. No new published property was inserted, so live propagation of a newly created published listing was not exercised.
- **Gallery/fallback:** the actual property has one local image, no Cloudinary assets, and no gallery set. Its details page showed one photo and a working Book Now link. A browser-only simulated 404 for that existing image triggered `/images/property-placeholder.svg` and the “Best Home photo unavailable” alt text; after removing the interception, the real local image loaded again. Multi-image rendering from a real Cloudinary-backed property remains unverified.
- **Data preservation:** no property, booking, favourite, user, or Cloudinary asset was created, updated, or deleted. The existing local image files were selected only in the browser's in-memory file picker and the form was reloaded without submission.

### Verification after the authorization correction

- `npm test`: **55 passed, 0 failed**.
- Isolated HTTP role checks: Super Admin dashboard route **200**; Admin and Super Admin property-list/form routes **200**; Host and User direct GET/POST attempts **403**.
- The Super Admin dashboard and property form templates rendered using isolated fixture data; no real database writes were involved.
