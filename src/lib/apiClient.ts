import {
  ChemicalRecord,
  ClinicalTrialRecord,
  FederatedSearchResponse,
  InstitutionProfile,
  ProteinRecord,
  Publication,
  ResearchDataset,
  ResearcherProfile,
  ResearchGrant,
  ResearchSoftware,
  ScientificConcept,
  SearchQuery,
  ServerCapabilities,
} from '../types/research';

// Optional absolute backend URL for static hosting (e.g. GitHub Pages).
// Leave unset when running the Express server locally on the same origin.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? 'https://meridian-scholar-api-eudy.onrender.com' : '')).replace(/\/+$/, '');

function apiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  url = apiUrl(url);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error(
      `The Meridian Scholar API is unavailable at ${API_BASE_URL || 'this origin'}. The backend must be deployed and reachable before scientific search can run.`
    );
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) msg = errBody.error;
    } catch {
      if (res.status === 404 || res.headers.get('content-type')?.includes('text/html')) {
        msg = 'The scientific API server is not connected. Deploy the backend service and check VITE_API_BASE_URL.';
      }
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function fetchCapabilities(): Promise<ServerCapabilities> {
  return fetchJson<ServerCapabilities>('/api/capabilities');
}

export function runFederatedSearch(query: SearchQuery): Promise<FederatedSearchResponse> {
  return fetchJson<FederatedSearchResponse>('/api/search', {
    method: 'POST',
    body: JSON.stringify(query),
  });
}

export interface EnrichmentResponse {
  publication: Publication;
  providerStatuses: Array<{
    provider: string;
    status: 'ok' | 'error' | 'skipped';
    durationMs: number;
    note?: string;
    error?: string;
  }>;
}

export function enrichPublication(publication: Publication): Promise<EnrichmentResponse> {
  return fetchJson<EnrichmentResponse>('/api/enrich', {
    method: 'POST',
    body: JSON.stringify({ publication }),
  });
}

export function searchDatasets(query: string, limit = 15): Promise<{
  items: ResearchDataset[];
  statuses: Array<{ source: string; status: string; count: number; error?: string }>;
}> {
  return fetchJson(`/api/discover/datasets?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export function searchSoftware(query: string, limit = 15): Promise<{
  items: ResearchSoftware[];
  statuses: Array<{ source: string; status: string; count: number; error?: string }>;
}> {
  return fetchJson(`/api/discover/software?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export function searchGrants(query: string, limit = 15): Promise<{
  items: ResearchGrant[];
  statuses: Array<{ source: string; status: string; count: number; error?: string }>;
}> {
  return fetchJson(`/api/discover/grants?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export function searchClinicalTrials(query: string, limit = 15): Promise<{
  items: ClinicalTrialRecord[];
  status: string;
  error?: string;
}> {
  return fetchJson(`/api/discover/trials?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export function searchResearchers(query: string, limit = 15): Promise<{
  researchers: ResearcherProfile[];
  institutions: InstitutionProfile[];
  statuses: Array<{ source: string; status: string; count: number; error?: string }>;
}> {
  return fetchJson(`/api/discover/researchers?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export function searchConcepts(query: string, limit = 12): Promise<{
  concepts: ScientificConcept[];
  chemicals: ChemicalRecord[];
  proteins: ProteinRecord[];
  statuses: Array<{ source: string; status: string; count: number; error?: string }>;
}> {
  return fetchJson(`/api/discover/knowledge?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export function clearServerCache(): Promise<{ cleared: boolean }> {
  return fetchJson('/api/cache/clear', { method: 'POST' });
}
