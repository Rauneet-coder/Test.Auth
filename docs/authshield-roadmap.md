# AuthShield v1 build roadmap

**Release promise.** A student signs in on a phone and a lab computer. From the phone, they revoke the lab login. After the server confirms, the next protected request from the lab browser fails, even with a freshly issued access token. The phone continues working. A request authorized before confirmation can finish. Each row on the devices page represents a login session, so two browsers on the same laptop may occupy two rows.

**Starting point.** Express, MongoDB, email verification, bcrypt, token rotation, a React playground and integration tests already exist. The current access token identifies the user. The current session record controls renewal. This roadmap links the two and gives the user control over individual logins. The [HLD](authshield-hld.md) has the current diagram and the target sign-out sequence.

## Build sequence

Treat each milestone as one reviewable outcome. Split implementation across smaller commits as needed. The suggested schedule assumes one developer working part-time. Advance when the acceptance check passes.

| Milestone | What you can demonstrate at the end | Suggested window |
| --- | --- | --- |
| 0. Safe local tests and CI | Tests only clean up their own database. PRs can build images safely. | Week 1 |
| 1. Safe repeat signup | A second signup preserves the pending account’s password. | Week 1 |
| 2. Reliable email activation | One current code activates the account once, including under concurrent requests. | Week 2 |
| 3. Session identity | Each login has an ID that survives token renewal. | Week 3 |
| 4. Enforce sign-out on protected routes | A signed-out browser immediately loses access to its profile. | Week 3 |
| 5. List and revoke my sessions | The phone can selectively revoke the lab session through the API. | Week 4 |
| 6. Signed-in devices page | A user completes the same operation from two browser windows. | Week 4 |
| 7. Reproducible release | A reviewer can run the whole demo from a clean checkout and inspect failures. | Week 5 |
| 8. Performance and portfolio evidence | A benchmark shows what immediate revocation costs, alongside a repeatable correctness demo. | Week 6 |

### 0. Make the test and release environments safe

**Change.** In [test setup](../backend/test/setup.worker.js), accept only the disposable database URI supplied by [the current test run](../backend/test/setup.js). Remove the ambient `MONGO_URL` and shared-file fallbacks from the destructive cleanup path. Abort before connecting when test metadata is missing. In [backend CI](../.github/workflows/backend.yml), build PR images without registry credentials. Publish a commit-tagged image only on an authorized main-branch push or release. Run the production build in [frontend CI](../.github/workflows/frontend.yml). Align CI and the Dockerfiles on Node 24 LTS and move the development file watcher out of production dependencies. [Node release schedule](https://nodejs.org/en/about/previous-releases)

**Done when.** A test with a dummy ambient URI and no injected run metadata aborts without calling connect or cleanup. A PR builds both components and skips publishing. Record the starting commit, commands and current test results. Keep the local token-key changes already in progress as a separate reviewable diff.

### 1. Preserve the pending account on repeat signup

**First feature PR.** Open the [registration recovery test](../backend/test/integrations/register.test.js). It currently asserts that a second signup replaces the first password. Change the assertion so the original stored hash remains identical and the second password is rejected. Run that case, see it fail, then change the matching pending-account branch in the [auth controller](../backend/src/controllers/auth.controller.js). A retry may offer another code under the resend policy. It must preserve the account and credential.

**Close the browser contract in the same journey.** Check the password before disclosing `EMAIL_NOT_VERIFIED`. Route a user who supplies the correct pending-account credentials to verification using `error.code`. Read field messages from `error.details` in the [browser helpers](../frontend/src/lib/workspace.js). Keep the generic invalid-credentials response for a wrong password.

**Done when.** Repeated signup cannot change the credential or create a second user. The correct pending login reaches verification, a wrong password receives the generic response, and an invalid form highlights the field named by the real API. Run the registration, login and browser contract tests together.

### 2. Make mailbox verification one atomic account change

**Product decision.** The mailbox owner sets the final password during activation. For the new browser flow, registration collects email and username. The verification screen collects the code and chosen password together. This also handles an address someone else registered first. Only a valid current challenge for a pending account can set that password. An already verified account cannot change its password through signup or verification.

**Data decision.** Put the active challenge on the [pending user](../backend/src/models/user.model.js). Store its version, keyed code digest, explicit expiry, attempts remaining and next resend time. Keep the digest key outside MongoDB. A correct verification conditionally matches the live version, expiry and attempts, sets the password hash and verified flag, and clears the challenge in the same write. Wrong attempts update only the same live version while attempts remain. Registration retry and both resend aliases call one issuance function. Reserve the new challenge and its cooldown before sending email. A delayed mail failure may invalidate only the challenge version it sent. Keep the pending account available for retry.

**Transition.** Relax the password requirement only for pending records. Move the registration password rules to activation and enforce bcrypt’s UTF-8 byte limit. Deploy the API and browser together for the portfolio release. Existing verified users keep their hashes. Give pending users on the old flow a fresh challenge and a clear prompt to set a password. For new pending users who have no password yet, login returns the generic invalid-credentials response and the UI offers a separate “Finish verifying your email” action. Retire the old code-only activation path at cutover. Remove the [old OTP collection](../backend/src/models/otp.model.js) from the read path. Do not put a TTL deletion index on the embedded field, since the enclosing document now represents a user.

**Done when.** Two concurrent correct submissions yield one activation. Concurrent resend attempts inside the cooldown issue one email. The fifth wrong attempt exhausts the challenge. An expired challenge fails even while its data exists. A delayed failure for challenge A leaves challenge B intact. Public resend returns the same acknowledgement for unknown and verified addresses as for pending ones. Distinguish an IP-level rate limit from an account-specific cooldown in public responses. [MongoDB atomic updates](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)

### 3. Give each login a stable identity

**Change.** Reuse the [session document’s ID](../backend/src/models/session.model.js) as the signed `sid` claim. On login, allocate the ID, persist the session and issue tokens only if persistence succeeds. On renewal, verify the refresh token and conditionally rotate its hash on an active, unexpired session for that user. Issue the new access token using the ID of the session actually updated. Keep the refresh token’s per-issuance ID separate. Use small shared issuance helpers so login and refresh produce the same claims.

**Rollout.** Ship issuance before enforcement. A valid old refresh cookie can resolve its session through the stored hash and receive new tokens. Once enforcement is on, an old access token without a session ID must renew or sign in. If split signing keys are enabled, document an overlap window for the old verification keys or explicitly communicate a one-time sign-in before key cutover.

**Done when.** Two logins for the same account get different session IDs. A successful refresh keeps the same session ID and changes the refresh credential. Two renewals using the same credential still yield one winner. A failed database write never returns credentials. Extend the existing [refresh tests](../backend/test/integrations/refresh.test.js).

### 4. Enforce current session state on protected requests

**Change.** Update [authentication middleware](../backend/src/middlewares/authenticate.js) to verify the signed token, then read the session by ID and owner from the MongoDB primary. Require an active session with a future expiry and an existing user. Attach the authenticated user and session to the request. Keep active-session decisions uncached in v1. Check expiry explicitly because MongoDB may remove expired documents later. [MongoDB TTL behavior](https://www.mongodb.com/docs/manual/core/index-ttl/)

**Failure contract.** A revoked, expired or unknown session receives `401`. A temporary MongoDB connectivity failure returns `503` with a request ID. Unexpected application errors remain `500`. The browser preserves its signed-in state on a transient outage and offers a retry.

**Done when.** Sign in twice, use existing single-session logout on B, and immediately call `GET /me` with both unexpired access tokens. A gets `200` and B gets `401`. Also test an expired session whose record still exists, a deleted user and a temporary database outage. This is the first backend demonstration of immediate revocation, before any device UI exists.

### 5. Ship the session-management API

Add two protected endpoints under `/api/auth` in the [auth router](../backend/src/routes/auth.routes.js). Follow the project’s existing error envelope.

| Endpoint | Proposed contract |
| --- | --- |
| `GET /sessions` | Return `200` with `sessions` and an optional next-page cursor. List the calling user’s active, unexpired sessions, newest login first, with a stable ID tie-breaker. Expose only session ID, browser label, sign-in time and `isCurrent`. Use a bounded page size such as 20. |
| `DELETE /sessions/:id` | Validate the ID. Revoke by owner and stable session ID. Record the first revocation time. Return an empty `204` for a valid ID whether the target was active, already revoked, missing or owned by someone else. Repeating a remote revocation from an active phone is safe. |

**Concurrency decision.** Revocation targets the session independently of its current refresh-token hash. Renewal can only update an active session. If renewal finishes first, revocation reaches the same record and invalidates the renewed credentials for later requests. If revocation finishes first, renewal fails. Test both orders explicitly with controlled synchronization. Use the current-session endpoint for normal local sign-out and clear its refresh cookie.

**Done when.** Two browsers for Alice and one for Bob produce independent results. Alice’s phone sees Alice’s two sessions, flags itself correctly, revokes the lab browser, and still reads its profile. Bob remains signed in. Repeating a remote revocation changes no other record. No list response contains a token, token hash or raw IP. Check the list query plan against seeded data before adding a compound index.

### 6. Build the devices page on the real API

**Change.** Add a signed-in devices view to the existing React workspace. Display browser label, sign-in time, a “This session” marker and “Sign out” on other sessions. Browser descriptions are hints supplied by clients. Use the existing logout action for the current session. Wire resend into the verification screen. The [API client](../frontend/src/services/api.js) currently attaches the bearer token only to `/me` and expects a message in every successful response. Explicitly authorize the two new first-party actions and handle the empty `204`. Disable the selected row while revocation is pending and update it only after confirmation.

**Done when.** In two isolated browser contexts, the lab profile loads before revocation, receives `401` afterward, and the phone still sees its profile. A lost connection leaves the row retryable. If the first deletion succeeded but its response was lost, the retry still clears the row. The activity inspector keeps credentials hidden.

### 7. Make the release reproducible

**Change.** Add a root Compose setup for frontend, API, MongoDB and a development mail inbox such as Mailpit. Support configurable SMTP alongside the existing [Gmail transport](../backend/src/services/email.service.js). Keep development inbox configuration scoped to local use. Route `/api/` to Express in the [frontend server](../frontend/nginx.conf). Preserve Secure cookies and verify the packaged app in a supported browser on localhost or with local HTTPS. Keep `/health` for process liveness. Add a bounded database readiness check that returns `503` while MongoDB is unreachable. Use request IDs to correlate a failing browser request with server logs while omitting tokens, passwords and codes.

**Done when.** From a clean checkout, `docker compose up --build` starts the stack without cloud credentials. A reviewer can receive a code, activate an account, sign in twice and revoke a session. Automate that journey through the packaged app. Stop MongoDB locally and verify the readiness and UI behavior, then restore it and complete a new request. Record the tested commit and release image tag.

### 8. Measure the cost and publish the evidence

**Experiment.** Save the commit immediately before milestone 4 and the release commit. Benchmark `GET /me` on both with the same data, machine, runtime, warm-up and independent sessions. The baseline already queries the user. Measure the extra cost of checking a session on every protected request. Try concurrency of 1, 20 and 50 on localhost, with three repeated runs per level. Use an isolated benchmark configuration for the rate limiter. Report sample count, throughput, median and p95 latency, and status counts. Exclude failures from successful-request latency and report them separately. Keep sample sizes and raw results with the reproduction command.

**Release evidence.** Publish a one-minute two-browser demo, the two refresh/revoke ordering tests, and the before/after latency table. Explain when the access check happens, which database read enforces sign-out and what happens during database downtime. Record one limitation: this single-instance release keeps rate-limit counters in process. Add a shared limiter only if deploying multiple API replicas.

**v1 is finished** when another person can run the stack, use their own two sessions, see the immediate revocation guarantee hold and repeat the measurements. Consider password recovery, passkeys or external sign-in as separate releases after that point.
