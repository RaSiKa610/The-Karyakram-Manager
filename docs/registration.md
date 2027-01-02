# Registration, passes and admission

## Local run

Run `npm run db:generate`, `npm run build` and `npm run local -- --production`. The local launcher checks a backup before upgrading existing data. It creates an Ed25519 signing key per environment, kept under the ignored `.local` directory. The local mail inbox receives test messages. No real payment gateway or cloud account is involved.

Open [Swaranjali](http://127.0.0.1:3187/events/local-demo-swaranjali) for a seeded example with a free main hall, a simulated paid balcony and a listening session. The demo is inserted once and its dates stay fixed so existing bookings do not move. On another event, open **Manage event → Registration settings & approvals** before anyone registers. Prices in the editor use rupees. The API uses integer paise. Settings lock while registrations are active.

Outside the launcher, supply a high-entropy NEXTAUTH_SECRET and an independent TICKET_PRIVATE_KEY. Generate an Ed25519 private key with Node's generateKeyPairSync and store the PKCS8 DER export as base64 in a server secret store. Keep it out of logs, client code, database backups and source control. All web instances must use the same key. Back it up separately. Replacing the key invalidates old signed codes, including printouts. Existing approved registrations receive new opaque identifiers on upgrade. Reopen My tickets to obtain a current code.

## Contracts

All mutations below use authenticated POST with an Idempotency-Key. Follow the [API guide](api.md) for retries.

| Endpoint under /api/v1 | Purpose |
| --- | --- |
| GET /events/{id} | Public options and schedules, plus the signed-in viewer's status |
| POST /events/{id}/book | Use the actions below. Empty input books an ordinary free event |
| GET /admin/events/{id}/registration | Organizer settings, active count and up to 50 pending leaders in chronological order |
| GET /user/tickets | Current viewer's active registrations, signed codes and up to ten recent updates for current events. Use the print query with a registration ID for a paper pass |
| POST /admin/check-in | Submit eventId, zoneId and ticketCode. Optional activity ID, exit and identity flags select an activity, check out or attest to a manual photo ID check |

- Send `book` with picks, assigned zone, optional waitlist consent (wait), separate free auto-confirmation consent (auto), and acknowledgement of optional conflicts (acknowledge). Server-side schedule checks reject mandatory overlap even with acknowledgement. Recorded activities are excluded.
- A leader uses `team`. Each member signs in and uses `join` with the private team code. The leader uses `submit` after everyone joins. Teams reserve whole groups of 2–20. The current version doesn't split teams.
- Use `confirm` to complete held places, with an answer when requested and explicit simulate consent for a paid order. A partial hold contains the available options only. Remove optional items with `drop`. Use `accept` or `decline` with the activity ID for an additional place. Use `cancel` to release a registration and `regenerate` to replace a compromised pass.
- Managers use `configure` with rules, `approve` or `reject` with a registrationId, `revoke` a confirmed registration after all visits have closed, or `cancelEvent`. Revocation cancels the whole team when applicable. Only the team leader submits the group's application. Applications do not consume capacity before approval.

## Consistency and timing

A conditional event update claims a simple free place. The partial unique index rejects duplicate active bookings. More complex commands take the event row lock before evaluating option and zone limits. Expired holds, releases, promotions, current attendance, transition history and notices change in the same transaction. Current attendance includes held places. CheckIn records the first admission and GateVisit records individual entry and exit times.

Run the jobs worker alongside the web process. It checks for expired reservations every ten seconds and retries queued email independently. Detailed forms and simulated payments hold seats for ten minutes. Team holds last fifteen minutes. Offers shorten to three minutes in the last hour. Closing time caps all holds. Free promotions require opt-in and completed required information. Otherwise the attendee receives an offer. The event queue considers whole teams in order, with up to three bypasses when the remaining event seats do not fit. Options have separate capacity checks. Optional activity offers reserve a place while outstanding.

Each QR uses an opaque ID and Ed25519 signature. Paid or restricted digital passes expire after 30 seconds. The ticket page refreshes them every 20 seconds. Printed passes require manual ID review. Gate staff need an active assignment for that event and zone, or management access. Online verification checks current permissions, ticket state, time, zone occupancy and previous visits. Staff can use a keyboard-style reader or paste a code. No offline admission, built-in camera scanner or automatic identity matching is provided. A live code can still be shared before first use.

## Event history

My tickets and the profile menu link to the signed-in user's event history at `/tickets/history`. Once the event ends or is marked completed, a confirmed booking appears only in history. A successful entrance scan records attendance even after checkout. Missing scans are labelled “No check-in recorded” because a missed scan cannot prove absence. Cancelled registrations, rejected applications, holds and waitlists are excluded. History contains no scannable or printable passes.

## Checks

Run `npm run test:registration` against a disposable PostgreSQL database. Run `npm run test:local` after a production build to exercise the HTTP flows. Also run `npm run lint` and `npm run typecheck`. The test launcher uses its own database and local mail inbox.
