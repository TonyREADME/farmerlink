# SHAMBA MARKET TECHNICAL AUDIT

Audit date: 2026-12-19

## 1. Overall assessment

SHAMBA MARKET is a deployable MVP foundation. The React/Vite UI, Express API, PostgreSQL schema, authentication and basic role-aware dashboards are present. It is not currently accepted as production-ready: order state synchronization is defective, payment processing is absent, coins are largely hardcoded in the UI, delivery and notifications are incomplete, and automated tests are absent.

## 2. Verified baseline

- [COMPLETE AND VERIFIED] Frontend and backend TypeScript projects compile; `npm run build` succeeded.
- [COMPLETE AND VERIFIED] React application, Express API, JWT authentication and role guards are present.
- [COMPLETE AND VERIFIED] PostgreSQL schema and seed scripts cover users, seller profiles, products, orders, seller orders, items, deliveries, coins and notifications.
- [COMPLETE AND VERIFIED] Live migration succeeds and the database contains the documented core tables and seed records.
- [COMPLETE AND VERIFIED] Live cross-role smoke test passes for customer, seller and admin login and role-scoped order/summary endpoints.
- [COMPLETE AND VERIFIED] Customer, seller and delivery order endpoints use parameterized SQL.
- [COMPLETE AND VERIFIED] Docker and standalone hosting artifacts are present.

## 3. Existing functional areas

| Area | Assessment | Evidence |
|---|---|---|
| Authentication | IMPLEMENTED BUT NOT VERIFIED | JWT login/me/register and bcrypt hashing exist in `server/routes.ts` and `server/middleware/auth.ts`. Live account tests are pending. |
| Product marketplace | COMPLETE AND VERIFIED | Public search/filtering, seller-owned catalogue isolation, creation, editing, soft deletion, ownership checks and stock validation are implemented and browser/API tested. |
| Cart and order placement | DEFECTIVE | Stock is locked and updated transactionally, but quantity values are not integer-validated, duplicate items are not consolidated, and no idempotency key exists. |
| Seller order status | IMPLEMENTED — AWAITING TEST | Transition validation and mixed-state parent derivation are implemented; live order `1` was reconciled from `placed/rejected/awaiting_assignment` to `cancelled/rejected/cancelled`. |
| Customer order history | IMPLEMENTED BUT NOT VERIFIED | `/orders/mine` is owner-filtered, but does not expose seller status history or cancellation/refund state. |
| Seller authorization | IMPLEMENTED BUT NOT VERIFIED | Seller updates filter by `seller_id`; live cross-seller tests are pending. |
| Coins | IMPLEMENTED — AWAITING TEST | Live balance/history, redemption, delivered-purchase rewards and admin adjustment APIs exist. The seed demo balance is 0 and transactions are the source of audit evidence. |
| M-PESA | IMPLEMENTED BUT BLOCKED EXTERNALLY | Sandbox Daraja STK Push and callback code exists; live sandbox confirmation is blocked by missing consumer key/secret, shortcode, passkey, callback URL/token and Safaricom approval. |
| Delivery | IMPLEMENTED — AWAITING TEST | Admin assignment, charge/pickup fields, partner transitions, customer tracking/confirmation and history are implemented and live-tested. |
| Administration | IMPLEMENTED — AWAITING TEST | Database-backed dashboard, account/seller/product moderation, order/payment/delivery monitoring and audit logs exist and passed API live testing. |
| Notifications | IMPLEMENTED — AWAITING TEST | Private list, unread count, mark-one, read-all and event-key deduplication exist and passed live API testing. |

## 4. Security and database concerns

- Local JWT secret has been regenerated and must still be replaced for any public deployment.
- CORS currently defaults to reflect all origins in local code if `CORS_ORIGIN` is absent.
- `NODE_ENV=production` in `.env` can affect frontend tooling and should be removed from the frontend environment file.
- No rate limiting is configured.
- No automated authentication, authorization or integration tests exist.
- Password policy is weak for demonstration registration (minimum 10 characters, no complexity requirement), but bcrypt cost 12 is used.
- Order status, refund, payment and status-history operations lack complete database constraints and audit records.
- M-PESA secrets and callback configuration are absent.
- Demo credentials are stored in a local `.env`; they must not be used publicly.
- The Docker Compose database image is PostgreSQL 16 while the directive references PostgreSQL 18; application SQL should remain version-compatible.
- Live PostgreSQL state could not yet be safely confirmed because the local database connection remained blocked.

## 5. External dependencies / blockers

- M-PESA Daraja consumer key/secret, shortcode, passkey, callback URL and Safaricom approval.
- Public HTTPS callback URL and production hosting approval.
- Production PostgreSQL credentials and hosting.
- Domain, DNS and TLS certificate.
- Owner confirmation before live payments or public deployment.
- Delivery coverage and fee rules.
- Coin earning/redeeming policy.

## 6. Corrective sequence

1. Complete order state machine, synchronization, cancellation, idempotency and history.
2. Verify and complete seller product and stock management.
3. Replace demo coins with audited coin transactions.
4. Implement M-PESA only with sandbox credentials and controlled mocks.
5. Complete delivery assignment/tracking.
6. Complete administration.
7. Complete notifications and reports.
8. Add security controls, tests and deployment procedures.
