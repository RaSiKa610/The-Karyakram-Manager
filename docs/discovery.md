# Search and discovery

## 0.28–0.30 · Search and ranking

Migration 0006 enables pg_trgm and builds GIN indexes for the search text and its full-text vector. The database role needs permission to enable this extension or the database administrator must install it in public first. The embedded test and demo databases include it.

Search uses PostgreSQL's simple text configuration, partial matches and word similarity across titles, descriptions, categories, venue information and active organizer names. An approximate Devanagari phonetic conversion works alongside a curated English, Hindi and Marathi dictionary in lib/discovery/terms.ts. The dictionary covers common event terms and city spellings. It is deliberately limited and does not translate arbitrary phrases. Original title matches receive more credit than phonetic or synonym matches.

| Relevance signal | Weight |
| --- | ---: |
| Text match | 50 |
| Explicit city or proximity | 15 |
| Time until the event | 15 |
| Selected interests | 10 |
| Registrations | 10 |

An explicit city match supersedes proximity. Missing signals are omitted from the weighted average. A selected city filter restricts results. Date and time filters use the venue's time zone.

## 0.31–0.32 · Filtering, ordering and distance

GET /api/v1/events accepts the same public query parameters as /events. POST /api/v1/events is a read-only search endpoint. Use a JSON body for device location and private preferences. Example body for a location supplied with permission follows.

```json
{
  "filters": { "q": "music", "radius": "25", "sort": "Nearest", "open": true },
  "point": [18.52, 73.857],
  "limit": 24
}
```

Include the returned meta.nextCursor in the next request with the same filters and context. A changed query requires a fresh cursor. The server resolves permissions and scores compact candidate records, then loads full cards only for the requested page and optional recommendation shelves. The browser handles layouts, staged filters, suggestions, a small in-memory cache and recent history. The first homepage request loads at most six events. Calendar and map views can load additional matching pages. Counts describe the whole match set.

Order by earliest first, latest first, newly added, most popular, most seats left, recommended, nearest, relevance or trending. Relevance appears for searches, nearest requires permission and trending appears once activity qualifies. The server rechecks availability on each query. Cancelled events are excluded from discovery and remain visible only in the owner's saved archive.

The browser requests location on demand. Bounding boxes narrow the database candidates before Haversine distance checks. Radii of 5, 10, 25, 50 and 100 km require known venue coordinates. Nearest sorting can fall back to approximate city centers. Online events have no physical distance. The app keeps precise device coordinates in memory for the current page and excludes them from URLs, analytics and persistent caches. City filters also work without permission.

## 0.33–0.36 · Recommendations, signals and privacy

| Recommendation signal | Weight |
| --- | ---: |
| Chosen interests, with recent categories as a weak signal | 30 |
| Prior check-ins | 25 |
| Saved event categories | 15 |
| Proximity | 15 |
| Similar users' activity | 10 |
| Trending activity | 5 |

The personalized shelf excludes hidden, fully booked and conflicting events. A third slot may introduce a new category. Collaborative suggestions require at least three neighbors who share a save or registration and also saved or registered for the suggested event. Explanations never include other attendees' identities.

Trending combines registrations (40), saves (20), views (15) and share actions (10), plus capacity filled (15). Each activity uses seven days of hourly counts, a 24-hour half-life and recent growth compared with the prior six days. At least three counted actions are required. Share actions include link copies and external share clicks. They cannot confirm that a recipient received a message.

- POST /api/v1/discovery/activity records a view or share. Daily keyed hashes deduplicate a given action per event and account or rotating guest identifier. Guest uniqueness is approximate. The server stores hourly totals for 12 months. The worker removes expired daily keys and aggregate rows.
- PUT /api/v1/discovery/activity saves a signed-in user's personalization setting. Turning it off disables behavioral ranking, removes peer suggestions and clears recent history on this device. Aggregate activity still contributes to trends. Saved events and transaction records remain separate.
- The browser stores up to five recent searches and 30 recently viewed IDs with a 30-day expiry. Expired entries are discarded on access. Users can clear both in Preferences. Submitted search terms can appear in the browser address and history. The app does not maintain a server-side search log.
- Search and current availability are calculated on request. The existing live event stream refreshes eligible attendee views. The worker updates trends every 15 minutes, refreshes stale peer suggestions in batches after six hours and refreshes accessed related lists after 12 hours. Stale caches also refresh on read. Saves, bookings and check-ins invalidate the viewer's peer data. Changes to an event invalidate its related list on the next read.

## Verification

Run `npm run test:discovery` using the local launcher. It creates and drops a scratch PostgreSQL database on port 55490. Run it separately from the media and recovery tests. Set DISCOVERY_BENCH=1 to add a 5,000-event single-request smoke test. It measures server work for individual queries. It does not establish concurrent throughput. The ranking stage still processes all matching candidate rows on the server. Profile this step and the text predicates before raising the target catalogue size.
