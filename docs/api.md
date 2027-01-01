# Karyakram API v1

Use `/api/v1` for application requests. The browser signs in through the existing NextAuth routes at `/api/auth` and sends the same session cookie to the API. Legacy application paths use the same handlers, access rules and rate limits. They retain their original response shapes for existing callers. Image downloads and event streams keep their own content types.

## Responses and paging

Successful JSON requests return `{ "success": true, "data": ... }`. Collection endpoints add `meta` when paginated. Errors use the HTTP status and a body such as `{ "success": false, "error": { "code": "ACCESS_DENIED", "message": "Organizer access required." } }`. A 429 response includes the wait time in seconds in both `Retry-After` and `error.retryAfter`.

| GET path under /api/v1 | Access | Result |
| --- | --- | --- |
| `/events?limit=24` | Public | Upcoming events in start-time order. For a signed-in viewer’s saved archive use `?saved=1&archive=1` |
| `/events/{id}` | Public, except drafts | Event details with viewer-specific flags |
| `/admin/events/{id}/attendees` | Event management | Approved registrations, names and check-in counts |
| `/user/alerts` | Signed-in viewer | Announcements in reverse chronological order and the ten latest booking confirmations |
| `/admin/reports?page=1&limit=20` | Organizers and administrators | Scoped event totals and attendance by event |
| `/events/{id}/updates?view=staff` | Event-specific | Live window, streaming availability and latest announcement |

For events, attendees and announcements, send the opaque `meta.nextCursor` back as `cursor` until it is null. Start time and ID resolve ties in discovery. Pages default to 24 items with a maximum of 100. Reports use numbered pages starting at one with totals. Discovery accepts GET filters such as `?q=music&city=Pune&open=1` and a read-only JSON POST to the same route. Keep the same search, user and preferences when passing a cursor. See [discovery](discovery.md) for examples and privacy controls.

## Safe retries

Provide a distinct `Idempotency-Key` on each logical POST to these v1 paths. Reuse it for retries of the same action, including the same payload.

- `/events/{id}/book` accepts [registration commands](registration.md) and returns the current registration state. An empty request books a standard free pass.
- `/admin/events` creates an event or a draft.
- `/admin/check-in` admits one pass.
- `/admin/broadcast`, `/admin/staff/invite` and `/admin/staff/duty` create announcements, invitations and duties.

The browser generates a UUID and retries a lost response once. It retains the key in memory for up to five minutes on an uncertain outcome. The server scopes keys to the account and action. PostgreSQL serializes requests sharing a key. A successful write and its receipt commit together. Identical retries return the saved status and body with `Idempotency-Replayed: true`. Reusing a key with different inputs returns 409. The receipt expires after 24 hours. Legacy callers may omit the key. Existing capacity checks, pass locks and registration constraints still apply.

## Live event updates

The browser checks the JSON updates endpoint before opening an EventSource on that URL with `Accept: text/event-stream`. Four conditions determine when it connects.

| Condition | Behaviour |
| --- | --- |
| Event window | Upcoming or ongoing event in its operational window. Operations and staff start 60 minutes early. Attendees start at the scheduled start. All views close 30 minutes after the end or sooner if event status changes. |
| Authorization | `operations` requires management access, `staff` requires an accepted assignment and `attendee` requires an approved registration. These checks also apply to guests registered through the existing booking flow. |
| Activity | The client closes the stream when its page is hidden, offline or unmounted. It checks eligibility again on return. |
| Feature | The management hub, zone view, check-in, staff console and registered attendee event page use live updates. Discovery and general navigation do not open streams. |

A PostgreSQL listener per web process shares notifications across active views. The server coalesces changes for one second and sends lightweight `change` events. Each view rereads its authorized REST data. Attendance counts and zone data come from the latest snapshot. PostgreSQL stores announcements, so older messages remain in Alerts after a disconnect. There is no offline push service or replay of every intermediate counter change.

The server rechecks access on change and during 15-second heartbeats. Streams close on revoked access, session expiry or a listener failure. The client uses a retry delay with jitter and REST polling if streaming fails. It also supports polling when the browser does not implement EventSource. The listener disconnects after the last subscriber leaves and a short idle period.

## Local configuration and rate limits

The local launcher applies migration 0004 after a verified backup. Set these environment variables before starting it to override the defaults.

| Setting | Default | Purpose |
| --- | --- | --- |
| `LIVE_SSE` | enabled | Set to `off` for polling-only hosting |
| `LIVE_SETUP_MINUTES` | 60 | Early access for staff and organizers |
| `LIVE_CLOSE_MINUTES` | 30 | Closing window |
| `TRUST_PROXY` | disabled | Set to `1` only behind a trusted proxy that overwrites X-Real-IP and blocks direct access |

Token buckets use an atomic PostgreSQL update and database time. The following capacities refill continuously over one minute. Each request costs one token.

| Operation | Burst capacity |
| --- | ---: |
| Browse | 180 |
| General writes | 45 |
| Booking | 6 |
| Check-in | 120 |
| Opening a live stream | 8 |
| Account endpoints | 40 |

The account routes use a shared source bucket and separate email limits. Other routes use the signed-in account or the anonymous source. Without a trusted proxy, anonymous traffic shares a local bucket. Each web process also caps simultaneous streams at three per user. The worker removes expired receipts and inactive buckets hourly. Receipts and backups can contain sensitive data, including ticket identifiers. Keep them private.

Run `npm run build`, `npm run test:local` and `npm run test:reliability` for local verification. These functional checks do not establish a production capacity or hosting cost.
