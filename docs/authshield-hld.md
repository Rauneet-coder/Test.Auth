# AuthShield — authentication and session management

AuthShield lets a person create an account, verify their email, sign in from multiple browsers, and decide which logins may continue. A developer integrates with one HTTP API. A small React app lets them try the complete flow and inspect responses with credentials hidden.

For the next release, give users a **signed-in devices page**. Someone who left their account open on a shared computer should be able to open AuthShield on their phone, recognize that browser session, and sign it out while keeping the phone signed in. A “device” here means one login session, identified by its browser description and time of login. One physical device can have multiple sessions.

## Current high-level design

![AuthShield architecture](authshield-hld.svg)

The Express API owns all account and session decisions. MongoDB stores durable state. Gmail delivers email verification codes through Nodemailer. In the current implementation, registration waits for the mail provider to accept the message. The browser talks only to the API. The user enters the emailed code in the browser.

| Stored record | What it contains | Why it exists |
| --- | --- | --- |
| User | Unique email, unique username, bcrypt password hash, verified flag | Identifies an account and records whether the mailbox has been verified. |
| Verification challenge | User, email, code digest, expiry, failed-attempt count | Limits the time and number of attempts available for email verification. |
| Session | User, refresh-token hash, revocation flag, expiry, IP, browser description and timestamps | Lets one user sign in more than once and lets the server refuse future refreshes for a revoked session. |

## Current API and user journey

All paths below are relative to `/api/auth`.

| Step | Endpoint | Behavior |
| --- | --- | --- |
| 1. Register | `POST /register` | Create a pending account and send a six-digit code. |
| 2. Verify | `POST /verify-email` | Verify the email using a code valid for five minutes. The configured attempt limit is five. |
| 3. Resend | `POST /resend-otp` | Request a replacement code. The normal resend cooldown is 60 seconds. |
| 4. Sign in | `POST /login` | For a verified user with the right password, create a new session and issue access and refresh tokens. |
| 5. Read profile | `GET /me` | Check the access token and return the user's username and email. |
| 6. Renew | `POST /refresh-token` | Replace the current refresh token and issue an access token. A conditional database update allows only one concurrent renewal with the same token. |
| 7. Sign out | `POST /logout` or `POST /logout-all` | Revoke the current refresh session or all of this user's refresh sessions. |

The **access token** lasts 15 minutes. React keeps it in memory and sends it with a protected profile request. The **refresh token** lasts seven days from issuance or renewal. The browser keeps it in a Secure, HttpOnly, SameSite=Strict cookie. The server stores its hash. Signing out stops future renewals immediately. A previously issued access token can still be accepted until it expires because the current profile check looks up the user, without checking the session's revocation flag.

## Flagship feature for the next release

**Remote sign-out that takes effect on the next request.** A student leaves a lab browser signed in and revokes it from their phone. Once the API confirms revocation, the next protected request from the lab browser must receive `401`, even if its access token has time left. The phone keeps working. A request that already passed authorization can finish.

```mermaid
sequenceDiagram
    participant P as Phone
    participant A as Express API
    participant D as MongoDB sessions
    participant L as Lab browser
    P->>A: Revoke my lab session
    A->>D: Mark session revoked for its owner
    D-->>A: Write acknowledged
    A-->>P: Signed out
    L->>A: Read profile with existing access token
    A->>D: Look up active session for this user
    D-->>A: No active session
    A-->>L: 401 Sign in again
```

**Backend design.** Give each login a stable session ID and include it in the signed access token. The session ID stays the same when tokens rotate. After checking the signature, token type and expiry, the API checks that the session belongs to the user, is active, and has not expired. Read current session state from the MongoDB primary. If the database is unavailable, return a temporary service error. For the rollout, require older access tokens without a session ID to renew through an active refresh session or sign in again.

**Concurrent requests.** Revocation targets the stable session ID and owner. Renewal updates the same document only while its current refresh-token hash matches and the session is active. If revocation wins, renewal fails. If renewal wins, revocation still reaches that same session, so tokens issued by the renewal cannot authorize a later request. Record the time of revocation. MongoDB supports conditional, atomic updates on one document. [MongoDB write atomicity](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)

## Build order

The [feature-by-feature implementation roadmap](authshield-roadmap.md) breaks this design into reviewable milestones, with endpoint contracts, rollout decisions, tests and release criteria. It includes the proposed transition to password selection during mailbox verification.

| Build in this order | Design decision | Acceptance check |
| --- | --- | --- |
| 1. Protect pending accounts | A repeated signup must preserve the pending account's password. Apply the same resend cooldown to any new email challenge. Require mailbox proof before allowing a password change. | Repeat signup with a different password. The stored credential remains unchanged. |
| 2. Make verification safe under concurrency | Bind each code to one versioned challenge. Atomically consume a valid challenge while checking expiry and attempt limits, and make the account verification update consistent with that consumption. Scope failed-delivery cleanup to that challenge. | Two simultaneous submissions produce one successful consumption. A late delivery failure cannot erase a newer challenge. |
| 3. Add remote sign-out | Add authenticated `GET /sessions` and `DELETE /sessions/:id` under the same API prefix. Return a public session ID, browser description, login time, and a current-session indicator. Enforce the session check described above on protected routes. | The revoked browser loses access to both profile and renewal after confirmation. The phone can still use both. A separate account cannot list or revoke either session. |
| 4. Make the demo reproducible | Package the API, browser app, MongoDB and a local mail inbox behind one startup command. Route browser API calls to Express in the packaged demo. Add one end-to-end test across the browser and API. | A reviewer can verify an account and demonstrate two independent sessions without supplying Gmail credentials. |

Keep the first deployment to one API instance. Its rate limits currently live in process memory. If a second instance is added, share the limiter state across instances and measure the results. Keep email delivery synchronous for the first demo. If delivery delays become a problem, introduce a durable email job and retry it independently of account creation.

## Demo and measurement

Record a 60-second demo in two browsers. Open the profile in both, revoke the lab browser from the phone, then request the profile again in each. Show the lab browser getting `401` and the phone getting `200`. Cover both possible orderings of renewal and revocation in integration tests.

Measure the cost of the new guarantee on `GET /me`. Compare the current user lookup with the new user-and-session checks under the same workload. Publish the machine, dataset size, concurrency, request count, errors and p95 latency (the time within which 95% of requests finish). Keep a commit reference for each run so a reviewer can repeat the comparison.

The implementation is in the [auth router](../backend/src/routes/auth.routes.js), [auth controller](../backend/src/controllers/auth.controller.js), [MongoDB models](../backend/src/models/), and [browser API client](../frontend/src/services/api.js). The [existing refresh integration tests](../backend/test/integrations/refresh.test.js) exercise concurrent rotation.
