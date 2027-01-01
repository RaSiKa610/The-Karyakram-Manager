# The Karyakram Manager

Coordinate a multi-zone event with an organizer, staff and attendees. The local demo includes eight event categories, a campus festival, a sample ticket and four accounts. It runs on your own machine with Next.js 16, React 19, NextAuth, Prisma and PostgreSQL. No cloud account, paid service, API key or Docker daemon is needed.

The responsive homepage uses local Playfair Display and Inter fonts, the animated Deepam lamp illustration and a live event calendar. Three upcoming events appear in chronological order in the spotlight. Calendar times use each venue's time zone. For city filtering enter the address as “Pune, India” or another city followed by “, India”. Other addresses use the venue name. Signed-in users have private saved events and collections. The illustrated ticket and dashboard are examples.

Demo events are created once when you start locally. Existing records and reservations are preserved. After the sample dates pass, create new events as the host or administrator to populate the calendar.

## Run locally

Install Node.js 24 LTS with npm. Use a regular user account. Open a terminal in the extracted folder containing package.json and run the following commands. On Windows you can also double-click Start-Local.cmd.

```sh
npm ci
npm run db:generate
npm run local
```

The first install downloads the packages, Prisma engines and a PostgreSQL binary for your OS. The launcher starts its own database, applies the schema and creates the demo accounts if there are no users. Wait for Next.js to be ready, then open [the local app](http://127.0.0.1:3187). The terminal prints a randomly generated **local demo password** shared by the four sample accounts. Keep it private.

| Account | What to try |
| --- | --- |
| admin@example.test | Open Portal and manage the sample event. |
| host@example.test | Create an event and manage just the events you own. |
| staff@example.test | Accept an invitation in Alerts, then open My Duties after a shift is assigned. |
| attendee@example.test | Open My Tickets for the sample pass, or reserve another event. |

Use separate browser profiles for different accounts. Stop the server with Ctrl+C. Restart with `npm run local`. The demo persists in `.local/demo`, including its generated credentials. Do not share or commit that directory. Ports 3187 and 55488 must be free. The launcher always targets its own loopback database, even if you have an existing DATABASE_URL.

## Accounts and email

Use **Create an account** to choose how you plan to use Karyakram. A six-digit code verifies your email before the account is created. Passwordless sign-in and password recovery also use email. Codes and links expire after 10 minutes. **Remember me** allows a session of up to 30 days. Other sessions last up to 12 hours. A password reset invalidates previous sessions.

Local email stays on this computer. Extract the official [Mailpit release](https://github.com/axllent/mailpit/releases) for your platform into .local/mailpit so the launcher can start mailpit.exe on Windows or mailpit on Linux and macOS. Alternatively run Mailpit separately on loopback. The [demo inbox](http://127.0.0.1:8025) uses port 8025 with SMTP on 1025. Tests use 8026 and 1026. Anyone with access to the local inbox can use the codes. Use sample data only and keep the inbox private.

For actual email delivery outside the demo, configure AUTH_MAIL=brevo, BREVO_API_KEY and MAIL_FROM with a verified sender in the server environment. Set NEXTAUTH_URL to the application origin. The test launcher always uses Mailpit. Keep secrets out of source control.

Organizer and dual accounts can create private drafts from **Workspace**. Completing the profile with a verified email activates publishing. An existing organizer name sends the profile to **Reviews** for an administrator to check. This checks email ownership and profile completion only. It does not certify the organizer's legal identity. To invite a registered attendee as staff, search for their full verified email address. They accept in **Alerts**.

## Event discovery

Search in English, Hindi or Marathi, try a spelling variation, or narrow the results by city, date and accessible features. Enable location to sort by distance and select a radius. In **Preferences** you can change interests, clear recent views and searches, or turn off personalization. See [search and discovery](docs/discovery.md) for scoring, privacy and test instructions. PostgreSQL needs the pg_trgm extension for migration 0006.

## Event covers

When creating an event, keep the category default, choose Kamal or Utsav, or upload a still JPG, PNG or WebP up to 5 MB and 32 megapixels. Preview the cover on desktop and mobile. For an existing event, the owner, a workspace manager or an administrator can open **Edit cover**, adjust the framing, zoom and shading, then select **Save cover**. **Restore default** returns to the category artwork when saved.

Covers on published events are public. Upload only images you have permission to share. Sharp strips metadata and saves a WebP master and a preview. A background job adds mobile and desktop versions when useful. Keep your original separately. Replacing a cover immediately removes public access to its old URL. Use **Edit cover → Restore previous upload** within seven days to bring back the previous image with default framing.

Local files live in a private media directory for each environment. PostgreSQL tracks ownership, usage, processing and recovery. See [environments, storage and quotas](docs/storage.md) for staging, Docker and production settings.

Deepam respects the device's reduced motion setting and has a play or pause button.

## Walk through an event

1. As admin, open the Campus Tech Fest management page and invite the staff account. As staff, accept the invitation in Alerts.
2. Return to the admin roster and refresh it. Add a duty for the main hall. Use the event date and a shift inside 10 AM to 5:30 PM in Asia/Kolkata.
3. Open the sample pass as the attendee. Before the shift, staff can inspect the assigned zone. For an immediate check-in test use the administrator account, or schedule a current event and assign a shift covering the present time. Scan the QR with a keyboard-style reader or paste the code copied from My tickets at the assigned gate. A second scan should be rejected.
4. Check the counts in the organizer portal. Send an announcement from Live attendance and check the attendee and staff inboxes.

## Permissions and limitations

A person can attend, organize and work at events through one account. Active owners can invite a verified user by full email under **Workspace → Manage members**. Invitees accept or decline in **Workspace**. Editors prepare private drafts. Managers can also publish and run events in that workspace. Admins can help manage published events across workspaces. Event staff accept separate assignments in **Alerts**. Staff check-in requires an assigned zone and an active shift.

See [Phase 0 architecture](docs/architecture.md) for the access rules, local upgrade, job processing and performance targets.

Events default to free registration. Organizers can configure simulated prices, activities, timed holds, waitlists, team entry and approval in Registration settings. My tickets shows the latest pass, status and alerts. The gate accepts a keyboard-style QR scanner or a pasted code. Check-in counts unique attendees and zone occupancy changes on entry and exit. See [registration and passes](docs/registration.md) for setup and limitations. Eligible live views stream changes during the event window and fall back to polling. The general inbox checks for announcements less often when quiet. See the [API guide](docs/api.md) for versioning, pagination, retries, rate limits and live updates.

Enter a single total capacity for the event. The server creates one general admission checkpoint for staff and scans. Existing event assignments remain valid. Type the venue address directly. Use an IANA time zone such as Asia/Kolkata when the venue differs from your device. Event start and end times must be on the same local day. The location selector and old cloud migration job have been removed.

## Verify the project

```sh
npm run lint
npm run typecheck
npm run build
npm run test:local
npm run test:media
npm run test:discovery
npm run test:reliability
```

The integration suite starts a production server and a separate local PostgreSQL cluster on ports 3188 and 55489. It writes fixtures under `.local/test`. It checks sign-up restrictions, workspace isolation, role revocation, staff shifts, background confirmations, booking concurrency, duplicate check-ins, announcements, cover uploads, cover permissions and closed events. To try a built demo, run `npm run local -- --production` after building.

## Backups and migrations

The local launcher runs versioned Prisma migrations with custom PostgreSQL in `prisma/migrations`. It verifies a backup before changing an existing application schema. While the demo runs it keeps **7 daily, 4 weekly and 3 pre-migration backups** under `.local/demo/backups`. It checks for missed backups on startup.

Run `npm run db:backup` while the demo is running to check today's schedule and list backup IDs. See [backup and recovery](docs/recovery.md) for verification and recovery into a separate database. Keep these files private. Copies on the same disk do not protect against disk loss.

## Existing PostgreSQL databases

The local demo requires no .env file. The local launcher handles the workspace upgrade and starts the notification worker. For an independent development server, run `npm run jobs` alongside the web process with the same database connection. The partial indexes are part of the versioned SQL migrations. For a separate development database, configure the variables in .env.example and use `npm run dev` with a unique NEXTAUTH_SECRET. Review schema changes on a backup before applying them. The cover editor adds framing fields to Event and a related EventCover table. Event.timeZone is new and defaults to UTC for older rows. Verify the intended venue time zone and stored instants before using old schedules. Inspect old role grants, previously seeded accounts and reservation counters before importing real data. The local launcher does not migrate existing external databases.

## Working with the source

This phase is based on 2a66759. A ZIP contains a complete snapshot. Extract into a new directory. Copying over the old project can leave obsolete files such as cloudbuild-migrate.yaml behind. If using the incremental Git bundle, import it from a clean clone containing 2a66759 with the following commands (adjust the path to the bundle as needed).

```sh
git bundle verify ../Karyakram-Event-Covers.bundle
git fetch ../Karyakram-Event-Covers.bundle refs/heads/event-covers:refs/heads/event-covers
git switch event-covers
```

The import creates a local branch without pushing or deploying anything.

Created by Rasika.
