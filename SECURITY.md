# MarginWatch deployment security

## Boundary

Version 4.11 blocks the personal broker feed on public hosts and whenever user accounts are configured. The current research package still contains material requiring permissions for commercial use. [Review the release conditions](QUALITY.md) before any external demonstration. Always create a separate empty volume for a shared environment. Existing local alert history, browser caches, downloads and old exports may contain personal quotes.

The supplied Compose service publishes only on 127.0.0.1. It is a personal workspace by default. Other local processes can access it, so enable accounts on shared machines. Never publish that port directly or set MW_LOCAL_ONLY on an internet-facing deployment.

The supported public configuration is a single application replica behind an HTTPS reverse proxy, with a persistent /data volume. The proxy must preserve Host, terminate TLS, redirect HTTP before it reaches the app, disable caching and buffering on /api, pass event streams, and block direct access to the application port. Set an idle timeout comfortably above the 20-second heartbeat. Apply network-level connection and login limits at the edge. The app does not treat client-supplied forwarded headers as trusted client addresses. Behind a proxy, the in-process failure limit can apply to multiple users sharing its address.

## Configuration

| Setting | Deployment value |
| --- | --- |
| MW_REQUIRE_AUTH | Set to 1. Railway forces this on, disables local mode and requires /data. |
| MW_PUBLIC_ORIGIN | Set the single external HTTPS origin, including any nonstandard port. Railway uses RAILWAY_PUBLIC_DOMAIN if no explicit origin is set. A custom domain should set this explicitly. |
| MW_USERS_JSON or MW_USERS_JSON_FILE | Supply one secret via the platform secret store or point the file setting at a read-only mount. The value is a JSON object mapping usernames to distinct, randomly generated passwords of 16–256 characters. The local workspace name is reserved. Keep the file outside the repository. |
| MW_UPSTOX_TOKEN or MW_UPSTOX_TOKEN_FILE | Optional credential for private, unauthenticated loopback use only. Never provision on a shared service. |
| MW_QUOTE_USER | Legacy account setting. It cannot enable the broker feed in authenticated or public mode. |
| MW_STATE | Use /data on a private, backed-up volume writable by the unprivileged node user. |

The public entry point refuses missing accounts or an unpinned public origin. Public mode ignores the personal token file from the local Docker volume. Application workers start after the launcher removes the account and broker secrets from the inherited environment. Mounted files and secrets configured through the hosting platform still require strict operator access controls. Use a private secret store, rotate credentials on suspected disclosure and restart the service to invalidate all sessions. Revoke broker tokens at the provider. Never include secrets or private filings in issues or screenshots.

## Application safeguards

- Public sign-in uses a secure, HTTP-only, same-site cookie. Session identifiers are random and the server stores only their digests. Sessions expire after 12 hours. Signing out or expiring a session ends its live streams. Each account allows eight sessions and twelve concurrent event streams. Sign out from Alerts or Help. The browser notifies other tabs of session changes. An opaque, non-authorizing view identifier binds tab requests and event streams to the original login. A stale tab must refresh before it can work with a replacement session.
- Private quotes, research, account data and event streams use no-store. The optional [icon endpoint](server/marks.mjs) is limited to local Compose with a private volume. In the default single-user setup, successful icon responses permit private browser caching for seven days. When account authentication is enabled the account hook sets no-store. Public mode returns no image.
- The three Terminal endpoints require the configured quote account. The server checks the owner of each event stream before sending a named terminal event. Browser requests include codes for the selected stock and watchlist. Avoid logging query strings. Orders, account holdings and broker credentials are absent from these requests.
- Requests check the configured host and browser origin. Mutations of the session and inbox require the application action header. The [OWASP session](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) inform these checks.
- The server bounds sign-in work, requests, queued inference, stalled streams and body sizes. Authenticated API traffic has a 120-request burst, replenishing five per second. The analyst and AI disclosure search endpoints share a separate twelve-request burst, replenishing one every three seconds. Stream events consume no requests. See [Fastify server options](https://fastify.dev/docs/latest/Reference/Server/).
- The runtime container uses a non-root user. Compose drops capabilities, disables new privileges, sets a read-only root filesystem and limits temporary storage, processes and logs. Keep the host patched and use equivalent safeguards on the deployment platform. See [Docker runtime controls](https://docs.docker.com/engine/containers/run/).
- The build pins the dependency tree. CI checks production dependencies against npm advisories. PDF.js was upgraded to 6.5.438 following [Mozilla's advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j). MarginWatch extracts text in a worker. The advisory concerns scripting in a viewer, so the package warning alone does not demonstrate that the server was exploitable.

## Shared browsers

Holdings, watchlists and preferences use account-specific browser storage when signed in. Terminal sends codes for quote requests. The server also stores saved monitoring rules and alert entries by owner, including any trade price that triggered an alert. The planner keeps its numeric inputs in the tab. Local volume backups can contain the personal feed credential and should be handled as secrets. Signing out revokes server access and closes the private stream. It does not erase browser storage or local CSV downloads. Anyone with access to the same browser profile may inspect those files and settings. Use separate browser profiles or private browsing on shared machines and keep financial data off public demo devices.

## Before opening a public URL

1. Run npm ci, npm audit --omit=dev --audit-level=high, npm run build, npm test and node tests/session-browser.mjs. Run the browser suite against a staging instance with non-sensitive data.
2. Verify the certificate, HTTP redirect, public hostname, edge request limits, restricted origin port and topic-specific data permissions. Confirm anonymous API access is denied, logout ends live updates, and two users see separate alert inboxes.
3. Use encrypted storage and backups. Use a SQLite-aware snapshot or stop writes for a consistent backup. Rehearse restoring the entire volume into an isolated environment. Check ownership after restoring. Keep broker credentials out of the backup or protect them separately.
4. Monitor worker failures, last successful feed timestamps, available disk, memory peaks and event lag. Keep headroom for parsing bursts and concurrent sign-ins. Test the expected traffic before choosing a memory limit.
5. Review regulatory and redistribution requirements for each feed. The built-in accounts support small private teams. For wider access, put a managed identity provider with MFA in front of the service.

The application tests cannot validate the hosting provider, certificate, firewall, identity provider, backups or incident response. Report security concerns privately to the repository owner.
