import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { LiteratureProviderId, Publication, SearchQuery } from './src/types/research';
import { runFederatedLiteratureSearch } from './server/providers/literature';
import { enrichPublicationMultiSource } from './server/providers/enrichment';
import {
  discoverClinicalTrials,
  discoverDatasets,
  discoverGrants,
  discoverKnowledge,
  discoverResearchersAndInstitutions,
  discoverSoftware,
} from './server/providers/discovery';
import { clearHttpCache, getCacheStats } from './server/http';

dotenv.config();

const STARTED_AT = Date.now();
const ALLOWED_PROVIDERS: Set<LiteratureProviderId> = new Set([
  'openalex',
  'europepmc',
  'pubmed',
  'crossref',
  'arxiv',
  'biorxiv',
  'medrxiv',
  'openaire',
  'doaj',
  'hal',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Allow the GitHub Pages frontend to call this separately hosted API.
  // Requests without an Origin (health checks and server-to-server calls) remain allowed.
  const allowedOrigins = new Set(
    (process.env.CORS_ORIGIN ?? 'https://stoicman7.github.io')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
  );

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin) && !allowedOrigins.has('*')) {
      res.status(403).json({ error: 'This website origin is not allowed to use the Meridian Scholar API.' });
      return;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigins.has('*') ? '*' : origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Render and uptime monitors use this endpoint to confirm the API is running.
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Meridian Scholar API', uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000) });
  });

  // Capabilities endpoint (exposes ONLY boolean configuration flags, never secrets)
  app.get('/api/capabilities', (_req, res) => {
    res.json({
      contactEmailConfigured: Boolean(process.env.CONTACT_EMAIL?.trim()),
      optionalKeys: {
        openAlexApiKey: Boolean(process.env.OPENALEX_API_KEY?.trim()),
        ncbiApiKey: Boolean(process.env.NCBI_API_KEY?.trim()),
        semanticScholarApiKey: Boolean(process.env.SEMANTIC_SCHOLAR_API_KEY?.trim()),
        coreApiKey: Boolean(process.env.CORE_API_KEY?.trim()),
        githubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
      },
      cacheStats: getCacheStats(),
      uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
    });
  });

  app.post('/api/cache/clear', (_req, res) => {
    clearHttpCache();
    res.json({ cleared: true });
  });

  // Federated literature search across up to 10 providers
  app.post('/api/search', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<SearchQuery>;
      const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
      if (!rawQuery || rawQuery.length < 2) {
        res.status(400).json({ error: 'Please enter a search query with at least 2 characters.' });
        return;
      }

      const providers = (Array.isArray(body.providers) && body.providers.length > 0
        ? body.providers.filter((p): p is LiteratureProviderId => ALLOWED_PROVIDERS.has(p as LiteratureProviderId))
        : Array.from(ALLOWED_PROVIDERS));

      if (providers.length === 0) {
        res.status(400).json({ error: 'Select at least one valid search provider.' });
        return;
      }

      const query: SearchQuery = {
        query: rawQuery.slice(0, 300),
        field: ['all', 'title', 'author', 'journal', 'doi', 'keyword'].includes(body.field ?? '')
          ? (body.field as SearchQuery['field'])
          : 'all',
        yearFrom: typeof body.yearFrom === 'number' && Number.isFinite(body.yearFrom) ? Math.floor(body.yearFrom) : undefined,
        yearTo: typeof body.yearTo === 'number' && Number.isFinite(body.yearTo) ? Math.floor(body.yearTo) : undefined,
        openAccessOnly: Boolean(body.openAccessOnly),
        documentType: body.documentType ?? 'all',
        sort: ['relevance', 'newest', 'oldest', 'citations'].includes(body.sort ?? '')
          ? (body.sort as SearchQuery['sort'])
          : 'relevance',
        providers,
        page: Math.max(1, Math.min(20, Math.floor(Number(body.page) || 1))),
        perProviderLimit: Math.max(5, Math.min(25, Math.floor(Number(body.perProviderLimit) || 12))),
      };

      const data = await runFederatedLiteratureSearch(query);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Federated search failed.' });
    }
  });

  // Multi-source publication enrichment
  app.post('/api/enrich', async (req, res) => {
    try {
      const pub = req.body?.publication as Publication | undefined;
      if (!pub || !pub.title) {
        res.status(400).json({ error: 'A publication object with a title is required.' });
        return;
      }
      const enriched = await enrichPublicationMultiSource(pub);
      res.json(enriched);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Enrichment failed.' });
    }
  });

  // Multi-modal discovery endpoints
  app.get('/api/discover/datasets', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Query must be at least 2 characters.' });
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 12));
    res.json(await discoverDatasets(q, limit));
  });

  app.get('/api/discover/software', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Query must be at least 2 characters.' });
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 12));
    res.json(await discoverSoftware(q, limit));
  });

  app.get('/api/discover/grants', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Query must be at least 2 characters.' });
    const limit = Math.min(15, Math.max(1, Number(req.query.limit) || 12));
    res.json(await discoverGrants(q, limit));
  });

  app.get('/api/discover/trials', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Query must be at least 2 characters.' });
    const limit = Math.min(25, Math.max(1, Number(req.query.limit) || 15));
    res.json(await discoverClinicalTrials(q, limit));
  });

  app.get('/api/discover/researchers', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Query must be at least 2 characters.' });
    const limit = Math.min(15, Math.max(1, Number(req.query.limit) || 10));
    res.json(await discoverResearchersAndInstitutions(q, limit));
  });

  app.get('/api/discover/knowledge', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.status(400).json({ error: 'Query must be at least 2 characters.' });
    const limit = Math.min(15, Math.max(1, Number(req.query.limit) || 10));
    res.json(await discoverKnowledge(q, limit));
  });

  // Vite middleware in dev; static dist serving in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Scholar server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Meridian Scholar server:', err);
  process.exit(1);
});
