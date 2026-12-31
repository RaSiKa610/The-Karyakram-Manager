# Environments and storage

## Run locally

| Environment | Command | Web / PostgreSQL / mail UI | Data |
| --- | --- | --- | --- |
| Development | `npm run local` | 3187 / 55488 / 8025 | .local/demo, seeded once |
| Testing | `npm run test:local` | 3188 / 55489 / 8026 | .local/test, fixtures only |
| Staging | `npm run staging` | 3189 / 55491 / 8027 | .local/staging, no demo seed |
| Docker staging | `npm run staging:docker` | 3190 / internal / 8028 | Separate Docker volumes, no demo seed |
| Production | Persistent Node server | Separate PostgreSQL database | Dedicated private bucket |

Build with `npm run build` before testing or running native staging. The native launchers override inherited database and storage driver settings. Local staging uses Mailpit so you can register a new account. The demo's `--production` flag only runs the compiled app. It still uses development data. The server records the environment in EnvironmentBinding and refuses to open a database assigned to another environment.

Docker staging uses the Compose plugin, generates credentials once under .local and runs a one-time migration container. Keep .local/staging.env with its volumes. Run `docker compose --env-file .local/staging.env down` to stop the stack without deleting data. Docker staging has independent volumes and does not run the embedded database snapshot scripts.

## Production configuration

Start with an empty, dedicated PostgreSQL database and run `npx prisma migrate deploy` from the matching release before startup. Never seed it. Keep credentials in the server environment. Supply DATABASE_URL, APP_ENV=production, an HTTPS NEXTAUTH_URL, a random NEXTAUTH_SECRET of at least 32 characters, and working account mail settings. The Docker runner defaults to APP_ENV=production. Next.js starts the job loops in the same persistent server for staging and production. Configure the proxy for SSE and uploads including multipart overhead.

Use MEDIA_DRIVER=s3 with MEDIA_BUCKET_URL set to the private HTTPS bucket base URL including the bucket name or dedicated prefix. Supply MEDIA_REGION, MEDIA_ACCESS_KEY, MEDIA_SECRET_KEY and an explicit MEDIA_GLOBAL_MB. The adapter appends the environment and an application-generated key. It uses signed GET, PUT and DELETE requests. Allow those operations only within the designated prefix. Do not give browsers the credentials or direct bucket URLs. Before deployment test the selected provider, actual quotas, transfer limits, backups and recovery. Switching drivers or prefixes does not copy an existing set of objects.

## Capacity and recovery

Limits are configurable through environment variables, in units of 1,048,576 bytes. Restart the server and worker together after changing them. Choose a global budget below the provider allowance, accounting separately for backups, provider-side versions, other objects, request counts and egress. The app measures its own ledger. It does not query a provider's billing API.

| Variable | Default | What it controls |
| --- | ---: | --- |
| MEDIA_IMAGE_MB | 5 | Submitted image before conversion |
| MEDIA_DOCUMENT_MB | 10 | Private original file |
| MEDIA_EVENT_MB | 15 | Total stored bytes per event |
| MEDIA_ORGANIZATION_MB | 50 | Total stored bytes per workspace |
| MEDIA_GLOBAL_MB | 1024 locally | Shared capacity, required explicitly for production |

At 75% the organizer sees a warning. Allocations above 90% are denied. The smallest available balance across the three scopes wins. No organization has guaranteed capacity. A PostgreSQL advisory lock serializes allocations. Staged uploads, pending sizes and recoverable files consume space until cleaned up. If optional sizes would exceed a limit, the verified master and thumbnail remain usable. Built-in themes consume no upload space.

Sharp accepts still JPEG, PNG or WebP up to 32 megapixels and produces a WebP master up to 2560 pixels and a preview up to 480. The worker generates 960 and 1920 pixel variants when smaller than the master. It retries failures with backoff up to five attempts. Inspect failed media.optimize jobs in OutboxJob and the associated MediaAsset before retrying. The original image is never written to disk. Existing database covers stay readable from LegacyCover until the worker verifies the stored files and commits the transition. Their public URLs stay the same.

| Removal | Live storage policy |
| --- | --- |
| Replaced cover | Hide immediately and retain for 7 days |
| Deleted event | Retain event media for 30 days |
| Replaced profile picture | Retain for 24 hours |
| Abandoned upload | Expire after 24 hours |
| Failed upload | Attempt immediate cleanup and retry outstanding entries during maintenance |
| Issued certificate | Excluded from automatic expiry |

Cleanup runs hourly in batches of up to 100. Active links prevent removal. Local backups follow the separate [recovery policy](recovery.md). Event covers are the current user-facing upload feature. The profile, gallery, logo, document and certificate storage helpers are internal building blocks for future pages.

## Organizer APIs

- `GET /api/v1/media/limits?organizationId=…` returns the effective balance and upload hints for an accessible workspace.
- `GET /api/v1/admin/events/{id}/cover` returns event-specific limits, processing status and the latest recoverable upload ID.
- `PUT /api/v1/admin/events/{id}/cover` accepts the existing multipart upload and framing options. A quota rejection returns 409 with code STORAGE_LIMIT.
- `PATCH /api/v1/admin/events/{id}/cover` with X-Restore-Cover set to a retained ID restores the image with default framing. Both workspace and event must match.
- Published covers support `?size=thumb`, `?size=mobile` and `?size=desktop`. Draft, replaced and deleted images are unavailable at the public endpoint.
