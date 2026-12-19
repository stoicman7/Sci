# Meridian Scholar

Scientific literature discovery and research-management application.

## Live interface

The frontend is deployed to GitHub Pages:

https://stoicman7.github.io/Sci/

## Important: frontend and API server

This project has two parts:

- **Frontend:** React + Vite. GitHub Pages can host the production build in `dist/`.
- **Backend:** the Express server in `server.ts`. It provides `/api/*` endpoints for federated literature search, enrichment and scientific discovery.

GitHub Pages cannot run the Express server. The interface can load on Pages without a backend, but live search, enrichment, dataset discovery, researcher lookup and other API-backed operations require the backend to be deployed separately.

To connect a deployed backend, add a GitHub Actions repository variable named `VITE_API_BASE_URL` (the backend origin, without a trailing slash). It must serve the same `/api/*` routes. The Pages workflow injects this value during the Vite build. Do not put private API keys in frontend variables.

## Run locally

Requirements: Node.js 22 or later.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and configure optional server-side API credentials as needed.
3. Start the full-stack development server: `npm run dev`
4. Open the local URL printed by Vite/Express (normally `http://localhost:3000`).

## Production build

- `npm run build` creates the static frontend in `dist/`.
- `npm start` starts the Express server. Set `NODE_ENV=production` after building to serve `dist/` and the API from the same Node process.

## Data

The personal library, projects, reading states, tracked searches and preferences are stored locally in the browser. Use the application's backup/export feature to keep a separate copy.
