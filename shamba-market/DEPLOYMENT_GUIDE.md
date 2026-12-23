# SHAMBA MARKET DEPLOYMENT GUIDE

## Production architecture

- Reverse proxy/load balancer terminates HTTPS and forwards to the Node/Express app container.
- The app container serves the built React frontend and REST API on port 4000.
- PostgreSQL runs on a private network, preferably managed by the hosting provider with encryption and automated backups.
- Persistent database storage is isolated from application containers.
- Database migrations run automatically before application startup in Compose.
- Monitoring should collect app/container health, database health, error logs and payment callback failures.

## HTTPS and proxy configuration

- Use a verified domain and TLS certificate provisioned by the provider or reverse proxy.
- Set `CORS_ORIGIN` to exact HTTPS frontend origins; never use wildcard CORS in production.
- Forward `X-Forwarded-For` and `X-Forwarded-Proto` only from a trusted proxy.
- Use HTTP to HTTPS redirects and TLS minimum version 1.2.
- Keep PostgreSQL, callback secrets and the JWT secret out of frontend environment variables and source control.

## Current status

The repository contains Docker and Compose deployment artifacts, but it is not production-approved. No public deployment or live M-PESA activation was performed.

## Safe local deployment

```powershell
Copy-Item .env.example .env
# Replace every secret and set POSTGRES_PASSWORD before starting.
docker compose up --build
```

Do not use demo credentials or seed data in a public environment.

The legacy manual steps are:

1. Copy `.env.example` to `.env` and replace secrets.
2. Configure an accessible PostgreSQL database.
3. Run `npm run db:migrate`.
4. Run `npm run db:seed` only for controlled demonstration environments.
5. Run `npm run build` and `npm start`.

## Production prerequisites

- Production PostgreSQL with encrypted connections and private network access.
- Strong JWT secret, correct CORS origins and HTTPS.
- Verified DNS and TLS.
- Database backup, restore test and rollback procedure.
- Monitoring and sanitized error logging.
- M-PESA sandbox approval and credentials, when authorized.
- Owner approval before live payments or public deployment.

## Database backup and restore

- Create logical backups with `scripts/backup-postgres.ps1` using `DATABASE_URL`.
- Store backups outside the application host and restrict them to the operations team.
- Retain at least 30 daily and 12 monthly backups for production, subject to legal and storage policy.
- Test restoration quarterly and after risky migrations.
- Restore only to a separate PostgreSQL database first; never restore over a live database without approval.
- Restore verification command: `pg_restore --list <backup.dump>` followed by application migration and smoke tests on the restored copy.
- Restore with `scripts/restore-postgres.ps1 -BackupFile <path> -DatabaseUrl <staging_database_url>`.

## Pre-publication checklist

- [ ] Owner approval for public hosting and deployment.
- [ ] Domain/DNS ownership and HTTPS certificate installed.
- [ ] Production PostgreSQL URL, network restrictions and backups verified.
- [ ] Strong unique `JWT_SECRET`, `POSTGRES_PASSWORD` and callback token installed.
- [ ] Exact production `CORS_ORIGIN` and `APP_URL` configured.
- [ ] Database migration rehearsal completed on a production snapshot copy.
- [ ] Demo accounts and seed data removed or disabled.
- [ ] Monitoring, sanitized logging and alert thresholds configured.
- [ ] M-PESA credentials supplied and sandbox end-to-end test passed before live activation.
- [ ] Live M-PESA activation approved separately by the project owner.

## Rollback

1. Stop traffic or set maintenance mode.
2. Retain application and database backups.
3. Redeploy the previous application image.
4. Run the previous migration only if a migration is reversible and approved.
5. Restore the database backup if data rollback is required.
