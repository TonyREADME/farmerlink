# Hosting guide

## Recommended first hosting setup
Use a Linux VPS or a container host that supports Docker, plus managed PostgreSQL if possible.

1. Upload this project to a private Git repository.
2. Provision PostgreSQL 15+ and keep it private.
3. Set environment variables from `.env.example` in the hosting dashboard.
4. Set `DATABASE_URL` to the production PostgreSQL connection string.
5. Set a unique `JWT_SECRET` (32+ random characters).
6. Build the Docker image and deploy the container.
7. Run database migration once: `npm run db:migrate`.
8. Seed only if you need initial admin/demo accounts: `node dist-server/db/seed.js` in the running container.
9. Put HTTPS in front of the app and set `CORS_ORIGIN` / `APP_URL`.
10. Configure automated encrypted backups and test restoration.

## Before a public launch
This codebase is an MVP starter. Do not process live payments until the M-PESA Daraja integration is implemented, callback signatures and transaction status are verified, duplicate callbacks are idempotent, refunds/reconciliation are tested, and the whole payment flow is reviewed. Do not expose the seed credentials. Add seller identity verification, customer support, legal terms, privacy policy, cookie/security review, monitoring and a tested incident response process.
