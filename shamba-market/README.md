# SHAMBA MARKET

A self-hostable, multi-vendor agricultural marketplace starter built with React, TypeScript, Express and PostgreSQL.

## Included in this release

- Responsive customer marketplace and product detail experience
- Seller dashboard inspired by the approved seller-dashboard direction
- Product listing and inventory management
- Shopping cart and checkout flow
- Order creation and seller order management
- Delivery partner workspace and delivery status updates
- Admin overview and basic user/product/order administration endpoints
- Role-aware navigation and API authorization
- PostgreSQL schema and demo seed data
- Docker Compose for local/self-hosted deployment
- Environment-based configuration

## Important production boundary

This is a deployable **MVP foundation**, not a fully audited production marketplace. Before accepting real customer money, complete the production checklist below, connect and verify a real payment provider integration, configure transactional email/SMS, complete security testing, and obtain legal/privacy review for the operating jurisdictions. The M-PESA module in this release is an integration boundary with safe placeholder behavior; it does not claim to process live payments.

## Requirements

- Docker Desktop / Docker Engine with Compose
- Node.js 20+ (for running without Docker)
- PostgreSQL 15+ (when running without Docker)

## Run with Docker

1. Copy `.env.example` to `.env`.
2. Replace all secrets and set a unique JWT secret.
3. Run:

   ```bash
   docker compose up --build
   ```

4. Open `http://localhost:8080`.

The frontend is served by the API container in production mode. PostgreSQL is exposed internally to the app container.

## Demo accounts

The seed script creates demo accounts. Set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_SELLER_EMAIL`, `SEED_SELLER_PASSWORD`, `SEED_CUSTOMER_EMAIL`, and `SEED_CUSTOMER_PASSWORD` in `.env` before starting the seed command.

Run migrations and seed (the runtime image includes compiled migration scripts):

```bash
docker compose exec app node dist-server/db/migrate.js
docker compose exec app node dist-server/db/seed.js
```

Do not use demo passwords in a public deployment.

## Local development

```bash
npm install
npm run dev
```

The API runs on `http://localhost:4000`; Vite runs on `http://localhost:5173` and proxies `/api`.

Create database tables:

```bash
npm run db:migrate
npm run db:seed
```

## Deployment outline

Deploy the app container and a managed PostgreSQL database, or use Docker Compose on a VPS. Set all variables from `.env.example`, configure HTTPS at your reverse proxy/load balancer, persist database storage, and configure backups. Do not expose PostgreSQL publicly.

## Production checklist

- [ ] Set strong unique secrets; never commit `.env`.
- [ ] Use HTTPS and secure cookie/session settings at the edge.
- [ ] Configure database backups and test restoration.
- [ ] Configure SMTP/email verification and password reset.
- [ ] Connect M-PESA Daraja using server-side credentials and verified callbacks.
- [ ] Add payment reconciliation, idempotency and refund workflows before real transactions.
- [ ] Configure delivery coverage, pricing and service-level policies.
- [ ] Review commission policy, seller terms, consumer protection and tax obligations.
- [ ] Complete penetration testing, dependency scanning and rate-limit tuning.
- [ ] Add monitoring, alerting and operational support procedures.
- [ ] Add image object storage/CDN for production-scale uploads; current MVP uses validated image URLs.
- [ ] Review Kenya Data Protection Act obligations and publish privacy/terms documents.

## Architecture

- `client/` — React + TypeScript UI
- `server/` — Express REST API, authentication and business rules
- `server/db/` — SQL schema and seed script
- `Dockerfile` / `docker-compose.yml` — self-hosting
