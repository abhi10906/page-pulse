# Page Pulse

A small tool that audits any URL: paste a link, get back HTTP status, response
time, page title, meta description, H1 count, images missing alt text, and
approximate word count.

Built for the Digital Heroes SDE internship task kit (Task A + Task B).

## Setup

Requires Node.js 18+.

```bash
npm install
npm start        # runs on http://localhost:3000
```

Open `http://localhost:3000` in a browser — paste a URL and click **Audit**.

Run the tests:

```bash
npm test
```

## API contract

### `POST /api/audit`

**Request body**

```json
{ "url": "https://example.com" }
```

**Success response — `200 OK`**

```json
{
  "url": "https://example.com/",
  "httpStatus": 200,
  "responseTimeMs": 184,
  "title": "Example Domain",
  "metaDescription": null,
  "h1Count": 1,
  "imagesMissingAlt": 0,
  "totalImages": 0,
  "wordCount": 28,
  "fetchedAt": "2026-07-24T12:06:09.960Z"
}
```

**Error responses**

| HTTP status | `error` code    | When it happens                                      |
|-------------|-----------------|-------------------------------------------------------|
| 400         | `INVALID_URL`   | Missing `url`, or it isn't a valid http/https URL      |
| 422         | `NOT_HTML`      | The page returned a non-HTML content-type              |
| 502         | `UNREACHABLE`   | DNS lookup failed or the connection was refused        |
| 502         | `FETCH_FAILED`  | Any other network-level failure                        |
| 504         | `TIMEOUT`       | The page took longer than 8 seconds to respond          |
| 500         | `INTERNAL_ERROR`| Anything unexpected — the process never crashes        |

Error responses always look like:

```json
{ "error": "TIMEOUT", "message": "The request to https://slow-site.com timed out after 8s." }
```

### `GET /health`

Returns `{ "ok": true }`. Used for uptime checks after deployment.

## Design decisions

1. **Audit logic lives in `src/audit.js`, separate from `src/server.js`.**
   The Express route only does HTTP plumbing (status codes, request
   parsing); the actual fetching/parsing is a plain async function. This is
   what let me unit-test the parsing logic directly with mocked HTML,
   instead of only testing through HTTP.

2. **Errors are a typed `AuditError` with a `code`, not string matching.**
   Early on I was tempted to `if (err.message.includes('timeout'))` — that's
   fragile because library error messages change between versions. Instead
   every failure path throws `new AuditError('TIMEOUT', ...)` etc., and the
   route layer maps codes to HTTP statuses via a lookup table. Adding a new
   failure case later means adding one entry to that table, not hunting
   through string checks.

3. **`validateStatus: () => true` on the axios call.**
   By default axios throws on 4xx/5xx responses. But a 404 or 500 page is
   still something the tool should *report on*, not treat as a fetch
   failure — the whole point is to audit pages that might be broken. So I
   disabled axios's automatic throw and instead only throw `AuditError` for
   things that are genuinely un-auditable (can't connect, timed out, isn't
   HTML at all).

## What I'd change with another day

- Add a response size cap (some pages are huge) and stream-parse instead of
  loading the whole body into memory.
- Cache repeated audits of the same URL for a short window to avoid hammering
  a site if someone re-submits by accident.
- Add basic rate limiting on `/api/audit` before putting this anywhere public
  long-term.

## AI usage note

I used Claude to scaffold the Express/Cheerio boilerplate and the error-code
mapping pattern, then rewrote the word-count and alt-text logic myself after
testing edge cases (empty `alt=""` vs missing `alt`, script/style tags
inflating word count) that the first draft got wrong. The design-decisions
section above reflects my own reasoning about tradeoffs, not the model's.
