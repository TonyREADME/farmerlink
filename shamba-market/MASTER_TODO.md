# SHAMBA MARKET MASTER TODO

## Complete marketplace repair — 2026-12-21

| Area | Status | Evidence |
|---|---|---|
| System audit | DONE | Complete route/schema/auth/frontend/test/live database audit recorded. |
| Seller registration integrity | DONE | Registration is transactional; pending sellers are denied active-seller management. |
| Seller data isolation | DONE | Seller-owned product/order predicates verified; cross-seller product/order requests returned 404. |
| Product visibility/restore | DONE | Suspended sellers excluded publicly; removed products can be restored and disappear from public listings. |
| Order detail APIs | DONE | Customer and seller detail endpoints return items, seller/customer and delivery data. |
| Order lifecycle/status synchronization | DONE | Cash order-to-delivery flow, invalid transitions, cancellation, stock restore and multi-seller parent status passed. |
| Idempotent order placement | DONE | Sequential and concurrent duplicate requests returned the same order and one database row. |
| Coin integrity/concurrency | DONE | Concurrent redemption returned 200/400, final balance 0 and one redemption transaction. |
| M-PESA callback integrity | DONE | Callback parse, receipt validation, duplicate success idempotency and missing-credential failure passed. |
| Delivery lifecycle | DONE | Admin assignment, partner transitions, unauthorized denial and customer status visibility passed. |
| Admin product moderation | DONE | Product status and audit record are committed atomically. |
| Notification persistence/deduplication | DONE | Individual read, mark-all-read and event-key deduplication passed. |
| Automated API integration | DONE | Gated marketplace/M-PESA lifecycle test passed with `RUN_MARKETPLACE_INTEGRATION=true`. |
| External Daraja sandbox | BLOCKED | Real credentials, public callback URL and provider approval are absent. |
| Production deployment | BLOCKED | DNS/TLS/production infrastructure and owner approval are absent. |

### Remaining acceptance gates
- Real Daraja sandbox/live payment test remains blocked by external credentials and provider approval.
- Public deployment remains blocked by infrastructure and owner approval.
- Browser marketplace E2E is partially verified by existing browser sessions; the gated API integration test is the repeatable acceptance harness.

## SHAMBA CONNECT — Technical design and database plan

### Architecture

- Keep the existing Express, React, TypeScript, PostgreSQL and Socket.IO stack.
- Use authenticated HTTP endpoints for durable state and authenticated Socket.IO events for live delivery.
- Use PostgreSQL transactions and `client_message_id` idempotency for reliable message persistence and reconnect deduplication.
- Use private server-side media storage with MIME/signature validation, 25 MB limits and participant-authorized download endpoints.
- Use browser WebRTC for one-to-one calls. Use a self-hosted mediasoup SFU for group calls so the server forwards RTP without relaying media through the application server.
- Keep transport encryption (TLS in deployment) and server-side access controls. Do not claim end-to-end encryption until client-side key generation, encrypted payloads and key exchange are implemented and tested.
- Keep call signaling in Socket.IO and store call lifecycle/history in PostgreSQL.

### Database plan

- Reuse the existing `connect_*` tables and additive `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` migrations.
- Preserve marketplace data: no destructive table or column drops.
- Add only additive Connect tables/columns for:
  - message edits/deletes/reactions/receipts and reconnect idempotency;
  - group participant roles and moderation;
  - update expiry/view records;
  - call lifecycle and SFU room metadata;
  - privacy, blocks and reports.
  - per-user message delete/pin/star state;
  - per-user archive/favourite/mute and notification settings;
  - profile/photo/theme/wallpaper settings;
  - presence/last-seen state;
  - status replies and call participant state.
- Add indexes for conversation message history, participant lookup, update expiry, call history and full-text search.
- Add a dedicated `connect_media` table if storage metadata must outlive message IDs; otherwise continue to store validated attachment metadata on `connect_messages`.
- Add group call participants and media worker metadata only when the SFU stage is implemented.

### Implementation sequence

1. Complete audit and define the new messaging data/component boundaries.
2. Rebuild the desktop/mobile WhatsApp-inspired UI without dashboard-style cards.
3. Complete private/group messaging, real-time delivery, message actions and per-user state.
4. Complete media/file sharing, camera capture, progress/retry and authorized downloads.
5. Complete groups, communities, administrators, announcements and moderation.
6. Complete SHAMBA Updates privacy, replies, viewers and new-status indicators.
7. Complete one-to-one and mediasoup group calls, controls, duration, TURN and history.
8. Complete marketplace product/order/delivery references and seller-buyer messaging.

### Acceptance gates

- Separate customer and seller accounts verify private message delivery, media access denial, group administration, updates, calls and marketplace references.
- Build, server typecheck, unit tests and focused Connect integration tests pass.
- Existing marketplace build and tests remain green.
- No paid infrastructure or deployment is performed without owner approval.

## Final acceptance status — 2026-12-21

- [DONE] Live API health and PostgreSQL connectivity.
- [DONE] Browser login screen renders correctly without stale demo credentials.
- [DONE] Customer, seller and administrator login smoke checks pass.
- [DONE] Production build, server typecheck, migrations and unit/security tests pass.
- [DONE] Browser customer registration, login and cash checkout journey.
- [DONE] Browser seller sign-in and workspace navigation.
- [IMPLEMENTED — AWAITING TEST] Browser administrator workspace and remaining full role journeys.
- [BLOCKED] M-Pesa sandbox/live approval and external callback requirements.
- [BLOCKED] Public DNS, HTTPS, production PostgreSQL, Docker runtime and owner deployment approval.


## Phase status

| Phase | Status | Summary |
|---|---|---|
| 1. Order management | IMPLEMENTED — AWAITING TEST | Status transitions, parent/delivery reconciliation, stock restoration and live cross-role endpoints are implemented; broader automated acceptance tests remain. |
| 2. Seller management | IMPLEMENTED — AWAITING TEST | Seller profile, product create/update/soft-delete, ownership, stock validation and database-backed reports are implemented; browser E2E acceptance remains. |
| 3. SHAMBA Coins | IMPLEMENTED — AWAITING TEST | Live balance, transaction history, redemption, duplicate-safe purchase rewards and admin adjustment are implemented; end-to-end browser and reward-delivery testing remains. |
| 4. M-PESA | BLOCKED | Sandbox-safe Daraja STK Push and callback code is implemented, but consumer key/secret, shortcode, passkey, callback URL/token and sandbox approval are absent. |
| 5. Delivery | IMPLEMENTED — AWAITING TEST | Assignment, charges, partner transitions, customer tracking/confirmation, history and live status consistency are implemented; browser E2E remains. |
| 6. Administration | IMPLEMENTED — AWAITING TEST | Database-backed dashboard, monitoring, moderation, seller/user actions and audit logs are implemented; browser E2E remains. |
| 7. Notifications/reporting | IMPLEMENTED — AWAITING TEST | Private notifications, unread/read-all behavior, event-key deduplication and customer/seller/admin reports are implemented; browser E2E remains. |
| 8. Security/QA | IMPLEMENTED — AWAITING TEST | Secret/CORS startup guards, JWT issuer/status checks, login/API rate limiting, security tests, dependency audit and backup scripts exist; browser E2E and restore rehearsal remain. |
| 9. Deployment | READY FOR OWNER APPROVAL — EXTERNALLY BLOCKED | Build/type/migration readiness and deployment artifacts are prepared, but Docker tooling, DNS, HTTPS, production PostgreSQL, M-Pesa live approval and public deployment approval are external. |
| 10. SHAMBA CONNECT redesign | IMPLEMENTED — DEVICE ACCEPTANCE PENDING | Professional desktop/mobile messaging UI, private/group messaging, media/camera, updates, direct/group calls, moderation/privacy, notifications and marketplace integration are implemented. Build, server typecheck, migration, unit tests and browser customer/seller message checks pass. Physical camera/microphone acceptance remains device/browser dependent. |

## Initial audit tasks

- [DONE] Inspect frontend, backend, database schema, migrations, seed, environment and hosting files.
- [DONE] Run baseline production build.
- [DONE] Create the mandatory audit and implementation documents.
- [IN PROGRESS] Establish live PostgreSQL state and database counts.

## SHAMBA CONNECT redesign status

- [DONE] Complete pre-development audit of Connect UI, APIs, Socket.IO, database, media, calls and role integration.
- [DONE] Rebuild the module as a full-viewport two-panel messaging application with separate mobile conversation/chat navigation.
- [DONE] Rebuild conversation list, filters, search, profile, settings, conversation info and status surfaces.
- [DONE] Implement real private/group messaging, real-time delivery, typing, presence, last-seen, read receipts and unread counts.
- [DONE] Implement edit, delete-for-me, delete-for-everyone, forward, reply, copy, pin, star and emoji reactions.
- [DONE] Implement media/file uploads, progress, retry, camera capture, voice-note recording, previews and authenticated downloads.
- [DONE] Implement group creation, discovery, member management, administrators, announcements, profile images and moderation.
- [DONE] Implement status publishing, viewing, replies, viewer lists, privacy and new-status indicators.
- [DONE] Implement direct WebRTC calls, incoming/reject/end/mute/camera/switch-camera/duration/TURN/reconnection states.
- [DONE] Implement mediasoup SFU group call signaling, producers, consumers, controls, duration and TURN configuration.
- [DONE] Implement marketplace product/order/delivery sharing and seller-buyer direct messaging.
- [DONE] Implement profile, privacy, theme, wallpaper, notification and sound settings.
- [IMPLEMENTED — DEVICE PENDING] Browser camera/microphone permission and real-device media acceptance.
- [NOT CLAIMED] End-to-end message encryption is not implemented; transport security and backend authorization are the verified privacy boundary.

## Phase 9 — Production deployment

- [DONE] Production architecture and rollback guidance documented.
- [DONE] Docker container/build, Compose migration startup and database-backed health checks prepared.
- [DONE] `.dockerignore` prevents local environment and build noise from entering images.
- [DONE] Compose rejects missing PostgreSQL password configuration.
- [DONE] Production environment template removes demo JWT/seed password placeholders.
- [BLOCKED] Docker image build unavailable because Docker tooling is not installed in this environment.
- [BLOCKED] Public deployment and HTTPS awaiting domain, TLS, production PostgreSQL and owner approval.
- [BLOCKED] Live M-Pesa activation awaiting separate owner/provider authorization.

## Phase 8 — Security and quality assurance

- [DONE] Production dependency audit found 0 vulnerabilities.
- [DONE] JWT uses HS256 with an issuer and server-side account/role/status revalidation.
- [DONE] Weak JWT secrets and missing production CORS configuration fail startup validation.
- [DONE] CORS explicitly allowlists configured origins and rejects foreign origins with 403.
- [DONE] Login and API rate limiters are configured.
- [DONE] Security unit tests cover weak secrets and issuer/algorithm behavior.
- [DONE] PostgreSQL backup and restore PowerShell scripts and restore procedure exist.
- [IMPLEMENTED — AWAITING TEST] Existing-token suspension behavior, restore rehearsal and end-to-end browser journeys.

## Phase 7 — Notifications and reporting

- [DONE] User-private notification listing and unread counts.
- [DONE] Individual notification read and read-all endpoints.
- [DONE] Customer/seller/admin report endpoints using database totals.
- [DONE] Notification event-key deduplication schema and major coin-payment deduplication helper.
- [DONE] Customer, seller and admin reporting UI surfaces.
- [IMPLEMENTED — AWAITING TEST] Browser notification E2E and scheduled/report export workflows.

## Phase 6 — Administration dashboard

- [DONE] Database-backed administrator dashboard statistics.
- [DONE] Customer/seller/delivery account monitoring and status actions.
- [DONE] Seller verification management.
- [DONE] Product moderation with recorded reasons.
- [DONE] Order, payment and delivery monitoring APIs.
- [DONE] SHAMBA Coins account monitoring and existing adjustment workflow.
- [DONE] Administrator audit log table and dashboard view.
- [IMPLEMENTED — AWAITING TEST] Browser E2E, search/pagination and confirmation workflows.

## Phase 5 — Delivery management

- [DONE] Delivery assignment by administrator with delivery partner validation.
- [DONE] Recorded delivery charges and pickup notes.
- [DONE] Partner-only status transitions and ownership checks.
- [DONE] Customer delivery tracking and delivered-order confirmation.
- [DONE] Duplicate customer confirmation prevention.
- [DONE] Delivery, seller-order and parent-order status consistency verified live.
- [IMPLEMENTED — AWAITING TEST] Browser E2E and failed-delivery recovery workflow.

## Phase 4 — M-PESA

- [DONE] Implemented sandbox-only Daraja access token and STK Push boundary.
- [DONE] Added customer-owned payment initiation with amount/phone/order validation.
- [DONE] Added pending, success, failure, cancellation and timeout payment records.
- [DONE] Added authenticated callback endpoint and callback amount/checkout verification.
- [DONE] Added duplicate checkout/provider-reference database protection.
- [BLOCKED] Live sandbox STK Push end-to-end test awaiting Daraja credentials and public callback URL.
- [BLOCKED] Safaricom callback approval and sandbox test accounts from the owner/provider.

## Phase 3 — SHAMBA Coins

- [DONE] Customer coin balance and transaction history APIs.
- [DONE] Duplicate-safe purchase reward references for delivered orders.
- [DONE] Backend-validated redemption with insufficient-balance protection.
- [DONE] Administrator coin account listing and adjustment API.
- [DONE] Negative balance and duplicate reference prevention.
- [DONE] Removed fixed 250-coin demo balance from UI and seed.
- [IMPLEMENTED — AWAITING TEST] End-to-end reward, redemption and browser journeys.

## Phase 2 — Seller management

- [DONE] Seller registration creates a pending seller profile.
- [DONE] Seller profile management reads and updates owned profile data.
- [DONE] Seller product creation, editing, status changes and soft deletion are implemented.
- [DONE] Seller and cross-seller ownership checks are enforced by API authorization.
- [DONE] Negative stock and invalid product fields are rejected.
- [DONE] Database-backed seller sales/report totals are implemented.
- [DONE] Seller browser views and product create/remove workflow are verified; cross-seller product isolation is fixed and verified.

## Phase 1 — Order management

- [DONE] Define and enforce valid parent/seller status transitions.
- [DONE] Persist seller status and synchronize parent/delivery status.
- [DONE] Reconcile the live defective parent status record and verify database state.
- [IMPLEMENTED — AWAITING TEST] Add immutable order status history.
- [IMPLEMENTED — AWAITING TEST] Add customer cancellation and stock restoration.
- [PENDING] Add refund records and payment-state-aware cancellation/refund rules.
- [PENDING] Make order placement idempotent.
- [PENDING] Prevent duplicate notifications.
- [PENDING] Verify authorization and workflows with customer, seller and admin accounts.
