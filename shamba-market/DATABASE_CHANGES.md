# SHAMBA MARKET DATABASE CHANGES

## 2026-12-19 audit

No database changes or record mutations were made during the audit.

Existing schema areas:
- `users`
- `seller_profiles`
- `products`
- `orders`
- `seller_orders`
- `order_items`
- `deliveries`
- `coin_accounts`
- `coin_transactions`
- `notifications`

## 2026-12-19 — Phase 1 reconciliation

Applied through `npm run db:migrate`:
- Recomputed every parent order status from seller-order statuses.
- Cancelled deliveries attached to rejected/cancelled seller orders.
- Reconciled live order `1` to parent `cancelled` and delivery `cancelled`.
- Recorded reconciliation delivery history without deleting or resetting records.

No schema columns or destructive migrations were added.

## 2026-12-19 — Phase 7 Notifications and reporting

- Added `event_key` to `notifications` using `IF NOT EXISTS`.
- Added unique partial index `(user_id,event_key)`.
- Notifications were read through the UI/API tests; no notification records were deleted.

## 2026-12-19 — Phase 9 Production deployment preparation

- No database schema changes were made.
- Deployment health and migration behavior use existing tables and live database connectivity.
- Migration startup was verified against the local PostgreSQL database.

## 2026-12-19 — Phase 6 Administration dashboard

- Added `admin_audit_logs` with an administrator foreign key and created-at index.
- Live controlled user and product moderation actions created audit records.
- Test suspension and product pause were reversed after verification.

## 2026-12-19 — Phase 5 Delivery management

- Added `charge_kes`, `confirmed_at` and `confirmed_by` columns to `deliveries` using `IF NOT EXISTS`.
- Live delivery 2 received charge 250.00 KES and customer confirmation.
- No delivery or order records were deleted.

## 2026-12-19 — Phase 4 M-PESA

- Added unique partial indexes for `payment_records.checkout_request_id` and `payment_records.provider_reference`.
- Added no M-Pesa provider records from live testing because credentials are absent.
- Existing order/payment tables were reused; no payment records were fabricated.

## 2026-12-19 — Phase 3 SHAMBA Coins

- Added unique partial index `idx_coin_transactions_reference` on `coin_transactions(reference)`.
- Demo seed balance changed from 250 to 0.
- Live controlled test added one grant and one redemption transaction to the demo customer account.
- No coin records or accounts were deleted.

## 2026-12-19 — Phase 2 seller management

No schema changes were required.
- Live test seller/profile and product records were added during controlled API smoke testing.
- Test products were soft-deleted by setting `status='removed'`; no product records were deleted.
- Seller ownership and profile fields continue to use the existing `seller_profiles` and `products` tables.

## Planned non-destructive Phase 1 changes

- Add order status history.
- Add delivery status history.
- Add order idempotency key and unique constraint.
- Add payment records/refunds fields needed for payment-aware cancellation.
- Add indexes for status and history queries.

Existing records will not be deleted or rewritten.
