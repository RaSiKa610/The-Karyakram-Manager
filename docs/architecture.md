# Phase 0 · Architecture decisions

Karyakram lets people discover and attend events, publish an event for an organization and coordinate staff at individual gates. The same person can do all three through one account.

| Decision | Implementation |
| --- | --- |
| 0.1 Application structure | A modular Next.js application shares PostgreSQL with a small worker. Booking is synchronous. Inbox confirmations run in the background. |
| 0.2 Scale | Design targets are 50,000 accounts, 500 organizations, 5,000 events, 5,000 attendees per event, 500 concurrent users and 50 registrations per second. Load testing is pending. |
| 0.3 Identity | One user can own one personal workspace and join multiple other workspaces. A staff assignment applies to one event. |
| 0.4 Tenancy | Organizations share a schema. Each event has a required organization. The creator records authorship. Child records inherit scope through the event. |
| 0.5 Authorization | Roles determine available actions. Workspace status, membership, assignment, zone and shift determine when and where the action is allowed. |
| 0.6 Verification | Verified accounts can prepare private drafts. A completed profile can activate publishing. Duplicate names, selected identity claims and resubmissions go to administrator review. This does not certify legal identity. |
| 0.7 Storage | Prisma models the relational core. The worker checks a strict JSONB payload containing only the registration ID before it processes a confirmation. |
| 0.8 Normalization | Keep ownership, memberships, duties and bookings separate. Composite foreign keys prevent assignments, zones and passes from crossing events. Existing capacity counters are updated inside transactions. Require query evidence before adding more derived fields. |
| 0.9 Indexes | Composite B-tree indexes cover workspace lists, dates, registrations, zones, check-ins and staff queries. Partial indexes enforce one active registration per person and event and speed pending job selection. |
| 0.10 Migrations | Prisma Migrate tracks the baseline, workspace changes and hand-written partial indexes. |
| 0.11 Recovery | Restore every application backup to an isolated database and compare table contents. A failed pre-migration check blocks the change. |
| 0.12 Retention | Keep 7 daily, 4 weekly and 3 pre-migration copies per local database. |

## API and communication

| Decision | Implementation |
| --- | --- |
| 0.13 Delivery | REST for application requests, selective SSE for active event views and adaptive polling fallback |
| 0.14 Versioning | URL prefix `/api/v1` for application routes with legacy compatibility |
| 0.15 Responses | Standard success or error objects with contextual metadata |
| 0.16 Pagination | Cursors for events, attendees and announcements. Page numbers for reports and administration |
| 0.17 Idempotency | User-scoped request keys, PostgreSQL transaction locks, saved receipts and existing integrity constraints |
| 0.18 Rate limiting | Token buckets with a distinct burst and refill rate for each operation |
| 0.19 Storage | PostgreSQL holds shared token balances. The worker removes expired entries. |

## Environments and media

| Decision | Implementation |
| --- | --- |
| 0.20 Environments | Separate development, testing, local staging and production configurations. Database binding and isolated demo seeding. |
| 0.21 Deployment | One persistent Next.js server with its worker, plus separate PostgreSQL. |
| 0.22 Hybrid storage | Private local files or a private S3-compatible bucket. PostgreSQL tracks ownership, sizes and hashes. |
| 0.23 Optimization | Sharp validates still images, strips metadata and produces WebP without enlargement. |
| 0.24 Timing | Synchronous master and preview, then durable jobs for smaller sizes with bounded retries. |
| 0.25 Master | Up to 2560 pixels. Original image uploads stay in memory. Private document bytes stay intact. |
| 0.26 Retention | Unlink immediately, retain for recovery, then check references and remove expired objects. |
| 0.27 Quotas | Event, organization and global limits apply together. Warn at 75% and stop new allocations at 90% of the global pool. |

See the [storage guide](storage.md) for configuration and limits.

See the [API guide](api.md) for request details, stream eligibility and local configuration.

## Search and discovery

See [decisions 0.28–0.36](discovery.md) for multilingual search, location, scoring, privacy and refresh policies.

## Who can do what

| Context | Access |
| --- | --- |
| Signed-in attendee | Own tickets, collections, invitations, booking confirmations and relevant announcements |
| Owner awaiting activation | Private drafts in their own workspace |
| Active owner | Draft, publish, manage events, invite and revoke workspace members |
| Active manager | Draft, publish and run events in that organization, including assigning staff |
| Active editor | View and create private drafts in the inviting organization |
| Accepted staff | View the assigned event and duties. Scan only in assigned zones from the start of the shift up to, but excluding, its end |
| Administrator | Review profiles and support published events across organizations. Private drafts still require workspace access |

The server builds authorization filters in `lib/organizations/policy.ts` and `lib/access.ts`. Session flags guide navigation. New endpoints must scope database operations to the signed-in user and resource. A supplied workspace ID only selects among permitted workspaces. Revoking a membership removes the associated rights on subsequent requests, including for events the member authored. Other roles and bookings remain independent.

## Booking and confirmation

1. `lib/registrations/book.ts` locks one event row, checks availability, creates the pass, queues a confirmation and updates the reservation count in one transaction.
2. A unique job key identifies the registration. `scripts/worker.ts` claims rows with `FOR UPDATE SKIP LOCKED`. The inbox timestamp and acknowledgement commit together. Reprocessing preserves the first timestamp. Malformed jobs are marked failed. Database errors trigger a retry with backoff.
3. A booking is available in Tickets immediately. Alerts shows recent confirmations after the worker runs. No external messaging service is involved.
4. Check-in locks the pass and conditionally increments occupancy for a zone with space. Staff permissions apply separately from workspace management.

## Local upgrades and verification

The launcher recognizes the previous application schema and existing workspace installations. For both, a verified restore using the corresponding migration history is required before adopting the baseline. New installations replay all migrations. See [local recovery](recovery.md) for scheduling, restoration and migration commands. External databases require their own backup and deployment procedures.

Run `npm run build` followed by `npm run test:local`. Tests use separate ports and data. In a separate development environment, `npm run jobs -- --once` processes up to 100 queued jobs and exits.

Before claiming capacity, benchmark both traffic spread over many events and a burst for the same event. Record throughput, p95 latency, errors, lock waits and final seat counts. The server scores candidate rows, then hydrates the requested page of cards. Measure candidate count and scoring time separately from browser transfer size. Inspect representative queries with `EXPLAIN (ANALYZE, BUFFERS)` on test data before adding specialized indexes or further caches.
