# OnlineBeri Ecommerce Learning Hub

Static learning portal and companion dashboard for OnlineBeri.

## Deploy the website

Import this folder as a new project in Vercel. The public learning portal is `index.html`; `vercel.json` provides the static routes and dashboard API rewrites.

## Dashboard backend

The admin dashboard needs the Cloudflare Worker and D1 database configured in `cloudflare/`. Follow `DEPLOYMENT.md`. Do not publish the local `data/` folder or SQLite database.

## Files

- `index.html` — learner onboarding portal
- `dashboard.html` — admin login and progress dashboard
- `assets/` — supplied background art and marketplace logos
- `resources/` — learning PDFs
- `cloudflare/` — Worker API and D1 migration
