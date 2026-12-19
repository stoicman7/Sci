# Meridian Scholar

Scientific literature discovery and research-management application.

## Frontend

https://stoicman7.github.io/Sci/

## Backend deployment (required for Search)

GitHub Pages hosts only the static React frontend. Scientific search, enrichment and discovery use the Express API in `server.ts`, so the API must run as a separate Node.js web service.

A Render Blueprint is included in `render.yaml`. To create the API service:

1. Open [Render](https://render.com/) and sign in.
2. Choose **New → Blueprint** and connect `stoicman7/Sci`.
3. Render reads `render.yaml` and creates the `meridian-scholar-api` web service.
4. Wait for the service health check at `/api/health` to pass.

The frontend's production build defaults to `https://meridian-scholar-api.onrender.com`. If Render assigns a different service hostname, set the GitHub Actions repository variable `VITE_API_BASE_URL` to the exact Render service origin (for example `https://your-service-name.onrender.com`), then rerun the Pages workflow.

The API allows requests from `https://stoicman7.github.io` only by default. Additional allowed origins can be supplied as a comma-separated `CORS_ORIGIN` environment variable on Render.

The free Render instance may spin down after 15 minutes without traffic and take about a minute to wake up. The first search after inactivity can therefore be slow. See [Render web services](https://render.com/docs/web-services).

## Local development

Requirements: Node.js 22.14 or later.

1. Run `npm install`.
2. Copy `.env.example` to `.env` and add optional provider keys as needed.
3. Run `npm run dev`.
4. Open the local address printed by the server (normally `http://localhost:3000`).

## Data

The personal library, projects, reading states, tracked searches and preferences are stored locally in the browser. Export regular backups from the app.
