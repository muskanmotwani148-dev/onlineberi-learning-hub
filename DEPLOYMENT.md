# OnlineBeri hosting

The public learning hub is a static Vercel site. The private admin dashboard and its API use a Cloudflare Worker with D1 storage. No OfficeNex account should be used for either provider.

## Cloudflare dashboard

1. Sign in to the intended Muskan Motwani Cloudflare account.
2. From `cloudflare/`, run `npx wrangler@latest login`, then `npx wrangler@latest d1 create onlineberi-dashboard`. Copy the returned ID into `wrangler.jsonc`.
3. Run `npx wrangler@latest d1 migrations apply onlineberi-dashboard --remote` and `npx wrangler@latest deploy`.
4. The Worker URL hosts the dashboard at `/dashboard.html` and the API under `/api/`. On first visit, create a unique admin password. There is no preset password.

## Vercel website and connection

Deploy this folder as a static project under the intended Muskan Motwani Vercel account. After Vercel gives the project URL, set `ALLOWED_ORIGINS` in the Cloudflare Worker to that exact origin. Then set `ONLINEBERRY_API_BASE` and `ONLINEBERRY_DASHBOARD_URL` in `assets/onlineberi-deploy-config.js` to the Worker origin and `https://<worker-origin>/dashboard.html`, respectively. Redeploy both projects so learner progress reaches D1 and the dashboard link opens the Cloudflare-hosted dashboard.

The dashboard collects learner-provided name and city and records their progress. Channel actions are self-confirmed; the site cannot verify subscriptions or follows.
