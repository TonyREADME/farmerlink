# SHAMBA MARKET TEST REPORT

## 2026-12-21 — Complete marketplace repair verification

| Test | Scenario | Result | Evidence |
|---|---|---|---|
| Baseline build/typecheck/tests/migration | Build, server typecheck, 13 tests and migration before repair | PASS | All completed successfully before changes. |
| Live database consistency | Counts and suspicious relationships | PASS | 9 users, 2 seller profiles, 10 products, 3 orders, 3 seller orders, 6 items, 3 deliveries, 5 coin accounts, 3 coin transactions, 1 payment record, 49 notifications, 10 audit records; zero active products from non-active sellers, orphan orders, paid-without-success records or coin balance mismatches. |
| Seller registration transaction | Register pending seller, deny active-seller management, admin verify, allow management | PASS | Register 201, pending seller products 403, admin verify 200, active seller products 200; temporary account cleaned. |
| Seller product ownership | Second seller attempts to patch first seller's product | PASS | Cross-seller PATCH returned 404; second seller product list remained empty. |
| Product restore/remove | Seller restores removed product, public listing appears, seller removes, public listing disappears | PASS | Restore 200, public visible true, delete 200, public visible false. |
| Suspended seller visibility | Active seller product, suspend seller, public listing, restore seller | PASS | Public listing excluded while suspended and seller account restored. |
| Customer order detail | Customer reads owned order items/seller/delivery summary | PASS | Detail 200 with 1 item. |
| Seller order detail | Seller reads owned seller order items and delivery | PASS | Detail 200 with 1 item. |
| Customer order ownership | Another customer requests temp order | PASS | 404. |
| Seller order ownership | Another seller patches temp seller order | PASS | 404. |
| Customer/seller/admin role isolation | Customer/seller request admin endpoint; customer requests seller endpoint | PASS | Admin endpoint 403 for customer/seller, seller endpoint 403 for customer. |
| Order status lifecycle | Customer cash order, seller accept/process/ready, delivery accepted/picked_up/in_transit/delivered | PASS | All transitions 200; customer order delivered; payment status cash_due; coin balance 1 with 1 transaction. |
| Invalid seller transition | Accepted -> accepted | PASS | First 200, invalid 400. |
| Customer cancellation | Place order, cancel, verify order status and stock | PASS | Cancel 200, order cancelled, stock restored to 2.00. |
| Multi-seller parent status | One seller ready, one seller accepted | PASS | Parent status ready; seller statuses ready/accepted. |
| Concurrent idempotent order placement | Two simultaneous requests with the same key | PASS | Responses 201/200, same order ID, database order count 1. |
| Delivery assignment | Admin assigns delivery partner and charge | PASS | Assignment 200, status assigned, partner 14, charge 250.00. |
| Delivery authorization | Customer attempts delivery status update | PASS | 403. |
| Concurrent coin redemption | Two simultaneous redemptions of 10 coins | PASS | Responses 200/400, final balance 0, one redemption transaction recorded. |
| Notification individual read | Admin adjustment creates notification, customer reads it | PASS | Before unread 1, read 200, after unread 0, read_at persisted. |
| Notification mark-all-read | Two notifications, mark all read | PASS | Before unread 2, read-all 200, after unread 0. |
| Notification event-key deduplication | Helper SQL and values | PASS | Unit test confirmed `ON CONFLICT (user_id,event_key)`. |
| Admin product moderation | Temp product paused by admin | PASS | Moderation 200, product paused, audit count 1. |
| M-PESA callback success | Controlled callback with amount and receipt | PASS | Callback 200, duplicate callback 200, order paid, payment record successful, provider reference persisted. |
| M-PESA invalid callback | Successful callback missing receipt | PASS | Callback 400, order pending, payment record initiated. |
| M-PESA missing configuration | Initiate with missing Daraja credentials | PASS | Initiate 400, order failed, payment record failed. |
| Gated marketplace integration test | API lifecycle, ownership, status and M-PESA callback | PASS | `RUN_MARKETPLACE_INTEGRATION=true npm test` passed 23/23 tests. |
| Browser customer order details | Customer signed in, opened My orders, clicked View details | PASS | Order #2 details rendered with Fresh tomatoes item, seller status and totals. |
| Browser seller order details | Seller signed in, opened Orders, clicked Details | PASS | Seller order #3 details rendered with milk item, delivery status and address. |
| Browser administrator workspace | Admin session loaded and Platform overview opened | PASS | Administrator navigation, platform overview and database-backed statistics rendered. |
| Production build | Final code | PASS | `npm run build` completed. |
| Server typecheck | Final code | PASS | `npm run typecheck:server` completed. |
| Final unit suite | Final code | PASS | 23/23 tests passed with integration enabled. |
| Database migration | Final code | PASS | `npm run db:migrate` completed. |
| Live Daraja sandbox | External credentials/callback approval | BLOCKED | No real Daraja credentials or public callback approval were provided. |
| Public deployment | DNS/TLS/production infrastructure | BLOCKED | Owner approval and production infrastructure are not available. |

## 2026-12-21 — SHAMBA CONNECT complete redesign

| Test | Result | Evidence |
|---|---|---|
| Pre-development Connect audit | PASS | UI, API, Socket.IO, media, calls, database, authentication, roles and visible interactions were inspected before redesign. |
| Production build | PASS | `npm run build` completed after the redesign. |
| Server typecheck | PASS | `npm run typecheck:server` completed. |
| Unit tests | PASS | 13/13 tests passed, including private retry/block, delete-for-me, pin/star, conversation state and mediasoup router checks. |
| Database migration | PASS | Additive redesign schema migrated successfully without dropping marketplace data. |
| Desktop messaging UI | PASS | Two-panel profile/list/chat layout, filters, search, message history, composer, info drawer and settings rendered. |
| Mobile messaging UI | PASS | Conversation-first screen, full-screen chat, back navigation and touch-friendly controls passed at 390×844. |
| Customer/seller private delivery | PASS | Browser customer and seller accounts sent and received direct messages through the rebuilt UI. |
| Group creation and messaging | PASS | Browser customer created a forced group conversation and sent a group message. |
| Message actions | PASS | Edit, emoji reaction, pin, delete-for-me and copy/menu interactions passed. |
| Status publishing/reply | PASS | Browser customer published a text status and seller replied through the status viewer. |
| Community discovery | PASS | Agricultural community list and join control rendered in the new-group dialog. |
| Settings/privacy/theme | PASS | Profile, privacy, last-seen, read receipt, theme, wallpaper, notification and sound settings rendered and saved. |
| Call overlay and controls | PASS | Direct call overlay, mute/camera/end controls and call status rendered; direct/group call signaling and SFU capabilities passed. |
| Marketplace integration | PASS | Product reference details, order/delivery sharing, and seller-buyer direct messaging route were implemented and typechecked. |
| Real-time notifications | PASS | Notification event listener and unread badge/dialog were implemented; browser live notification delivery requires a separate-session acceptance run. |
| Camera/microphone device acceptance | PENDING | Real device permission/capture/call media requires browser/device permission. |
| End-to-end encryption claim | NOT CLAIMED | Client key exchange and encrypted payload storage are not implemented; only transport security plus backend authorization were verified. |

## Baseline

| Date | Test | Result | Evidence |
|---|---|---|---|
| 2026-12-19 | `npm run build` | PASS | TypeScript project build and Vite production build completed. |
| 2026-12-19 | Dependency audit review | PARTIAL | Existing report identifies Zod <4.6.6; package is declared as 4.6.7. A fresh audit remains to be run. |
| 2026-12-19 | Live PostgreSQL connectivity | PASS | `npm run db:migrate` completed and live table counts were verified. |
| Order state unit tests | PASS | 3 state/transition tests passed after mixed-state and fulfilment-stage rule updates. |
| Cross-role API smoke test | PASS | Seeded customer, seller and admin accounts authenticated; customer orders, seller orders and admin summary returned through role-scoped endpoints. |
| Live status reconciliation | PASS | Order `1` changed from inconsistent parent status `placed` to reconciled `cancelled`; seller remained `rejected` and delivery became `cancelled`. |
| Seller profile and report | PASS | Live approved seller profile and database-backed report endpoint returned successfully. |
| Seller product CRUD | PASS | Live seller created, updated and soft-deleted a product. |
| Cross-role and cross-seller ownership | PASS | Customer role and second-seller attempts were denied when targeting another seller-owned product. |
| Negative stock validation | PASS | Live product update rejected negative stock with a Zod validation error. |
| Coin account baseline | PASS | Seeded demo account initialized at 0 with no demo balance. |
| M-Pesa callback authentication | PASS | Callback without configured token was rejected with HTTP 503. |
| M-Pesa missing credentials | PASS | Fresh M-Pesa order initiation identified every missing Daraja sandbox variable and sent no external payment request. |
| M-Pesa live sandbox transaction | BLOCKED | External Daraja credentials, callback URL/token and sandbox approval are absent. |
| Delivery assignment | PASS | Admin assigned live delivery 2 to an active delivery partner with a 250 KES charge. |
| Delivery partner transitions | PASS | Accepted, picked up and in-transit states passed live; administrator status access was denied. |
| Customer delivery tracking | PASS | Customer `/deliveries/mine` returned the delivery and its live status. |
| Delivery confirmation | PASS | Customer confirmed delivered order and duplicate confirmation was rejected. |
| Delivery status consistency | PASS | Live delivery, seller order and parent order were all delivered with recorded charge and confirmation. |
| Admin dashboard read APIs | PASS | Live admin dashboard returned users, products, orders, deliveries, payments, sellers and audit data. |
| Customer denial of admin APIs | PASS | Customer role was denied access to administrator user lists. |
| Account suspension | PASS | Admin suspended a customer, login was rejected while suspended, and reactivation restored login. |
| Product moderation | PASS | Admin paused and restored a product through the live moderation API. |
| Administration audit | PASS | Four live suspension/reactivation and product moderation audit entries were verified with reasons. |
| Notification unread/read-all | PASS | Live customer unread count went from 6 to 0 after read-all. |
| Notification privacy | PASS | A customer could not mark a seller-owned notification read; role lists remained separated. |
| Customer report | PASS | Customer order, spend, delivery and coin report returned live database totals. |
| Seller report | PASS | Seller order, gross, net and delivered/cancelled totals returned live. |
| Admin report | PASS | Administrator user and marketplace totals returned live database records. |
| Weak JWT secret rejection | PASS | Security config rejected a placeholder JWT secret. |
| JWT issuer and algorithm tests | PASS | HS256 and `shamba-market` issuer behavior passed positive/negative tests. |
| Production dependency audit | PASS | `npm audit --omit=dev` found 0 vulnerabilities. |
| Backup scripts | IMPLEMENTED — AWAITING TEST | Backup/restore scripts exist; no production backup or restore rehearsal was performed. |
| Explicit CORS allowlist | PASS | Allowed localhost origin passed; evil origin returned HTTP 403. |
| Existing JWT after suspension | PASS | An already-issued customer JWT was rejected after account suspension, then account was restored. |
| Browser login rendering | PASS | The login page rendered correctly at `http://localhost:5173` without stale demo credential text or prefilled passwords. |
| Browser customer registration | PASS | Registration UI created a browser acceptance customer after the form-state fix and switched to sign-in. |
| Browser customer login | PASS | A browser-created customer signed in and reached the customer overview. |
| Browser customer checkout | PASS | Browser customer added a product, opened cart, placed a KSh 50 cash order, and saw order `#3` in order history. |
| Browser seller login | PASS | A verified acceptance seller signed in and reached the seller overview/product/order navigation. |
| Browser admin login | PASS | The existing local administrator account was identified and reset for controlled testing, then signed in and reached the full platform overview. |
| Admin account suspension/restoration | PASS | Browser UI suspended and restored a test customer; both status transitions and audit entries passed. |
| Admin product moderation/restoration | PASS | Browser UI removed a product; API restoration returned it to active status and audit logging passed. |
| Seller cross-account product isolation | PASS | Fresh second-seller login returned zero owned products instead of public/Green Valley listings. |
| Seller product create/remove | PASS | Browser seller created `Browser CRUD Product`; direct seller DELETE returned success and PostgreSQL status changed to removed. |
| Seller browser views | PASS | Browser seller Products, Earnings and Shop profile views rendered with role-specific navigation. |
| Final live role smoke test | PASS | Health reported database connected; customer, seller and admin logins all returned their configured roles. |
| Docker tooling | BLOCKED | Docker executable is unavailable in this environment, so no image/Compose build was executed. |
| Final deployment local validation | PASS | Live migration, 6 unit/security tests, server typecheck and production build passed. |
| Deployment artifact build | PASS | Production TypeScript/Vite build passed; Docker image build remains externally unverified. |
| Admin coin grant | PASS | Live admin adjustment added 25 coins and recorded a transaction. |
| Coin redemption | PASS | Live customer redemption deducted 10 coins and returned the new balance. |
| Duplicate coin reference | PASS | Reusing an admin transaction reference was rejected. |
| Connect private message retry | PASS | Reconnect idempotency returned the existing client message. |
| Connect block authorization | PASS | A symmetric participant block denied private message send. |
| Connect direct conversation reuse | PASS | Existing contact conversation reuse passed for contacts-only privacy. |
| Mediasoup SFU router | PASS | Local worker/router returned Opus, VP8 and H264 capabilities. |
| Connect database migration | PASS | Additive migration expanded group call type and preserved marketplace tables/data. |
| Live customer/seller private messaging | PASS | Customer send and seller reply were persisted and read by both accounts. |
| Live private media upload/download | PASS | Customer uploaded a validated PNG and seller participant downloaded it. |
| Live group creation/member administration | PASS | Customer created a group and added a delivery participant; participant list updated. |
| Live one-to-one call signaling | PASS | Customer initiated a video call and seller accepted it; database status became accepted. |
| Live group call signaling/SFU | PASS | Customer initiated a group video call, seller joined, SFU capabilities returned and call end persisted. |
| Browser customer/seller real-time messages | PASS | Browser customer and seller accounts saw messages from each other in both directions after Socket.IO proxy configuration. |
| Browser Connect UI | PASS | Customer/seller navigation, conversation selection, message composer, group roster, privacy, updates and call history rendered. |
| Camera/microphone device acceptance | PENDING | Browser permission and real device capture/call media require a device-capable acceptance run. |

## Pending acceptance tests

- Customer, seller and administrator login.
- Cross-seller order status authorization.
- Valid and invalid seller status transitions.
- Parent/seller status synchronization.
- Stock restoration on cancellation.
- Duplicate and idempotent order placement.
- Coin transaction integrity.
- M-PESA sandbox callback and duplicate replay.
- Delivery ownership and status transitions.
- Notification privacy and read-state updates.
- Frontend production build and end-to-end journeys.
