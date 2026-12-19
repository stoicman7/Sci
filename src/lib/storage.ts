import {
  BackupPayload,
  LibraryEntry,
  LiteratureProviderId,
  Publication,
  ResearchProject,
  TrackedSearch,
  UserPreferences,
} from '../types/research';
import { mergeTwoPublications } from './dedup';

export const CURRENT_SCHEMA_VERSION = 2;
const DB_NAME = 'meridian_scholar_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const FALLBACK_PREFIX = 'meridian_scholar_v2:';

export const DEFAULT_LITERATURE_PROVIDERS: LiteratureProviderId[] = [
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
];

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  defaultProviders: DEFAULT_LITERATURE_PROVIDERS,
  defaultSort: 'relevance',
  defaultPerProvider: 12,
  citationFormat: 'apa',
  autoEnrichOnInspect: true,
  lastSchemaVersion: CURRENT_SCHEMA_VERSION,
};

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }
  try {
    const raw = localStorage.getItem(FALLBACK_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          try {
            localStorage.setItem(FALLBACK_PREFIX + key, JSON.stringify(value));
          } catch {
            // Ignore quota fallback error
          }
          resolve();
        };
      } catch {
        resolve();
      }
    });
  }
  try {
    localStorage.setItem(FALLBACK_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore quota errors cleanly
  }
}

export interface PersistedWorkspace {
  library: LibraryEntry[];
  projects: ResearchProject[];
  trackedSearches: TrackedSearch[];
  preferences: UserPreferences;
  recentQueries: string[];
}

export function migrateLibraryEntry(entry: LibraryEntry): LibraryEntry {
  return {
    ...entry,
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    notes: typeof entry.notes === 'string' ? entry.notes : '',
    isFavorite: Boolean(entry.isFavorite),
    isImportant: Boolean(entry.isImportant),
    readingStatus: entry.readingStatus || 'unread',
    publication: {
      ...entry.publication,
      keywords: Array.isArray(entry.publication.keywords) ? entry.publication.keywords : [],
      topics: Array.isArray(entry.publication.topics) ? entry.publication.topics : [],
      fullTextLocations: Array.isArray(entry.publication.fullTextLocations) ? entry.publication.fullTextLocations : [],
      funders: Array.isArray(entry.publication.funders) ? entry.publication.funders : [],
      integrityFlags: Array.isArray(entry.publication.integrityFlags) ? entry.publication.integrityFlags : [],
      conflicts: Array.isArray(entry.publication.conflicts) ? entry.publication.conflicts : [],
      citationCounts: Array.isArray(entry.publication.citationCounts) ? entry.publication.citationCounts : [],
      provenance: Array.isArray(entry.publication.provenance) ? entry.publication.provenance : [],
      sources: Array.isArray(entry.publication.sources) ? entry.publication.sources : [],
      sourceUrls: entry.publication.sourceUrls ?? {},
      fieldStatus: entry.publication.fieldStatus ?? {},
      identifiers: entry.publication.identifiers ?? {},
      authors: Array.isArray(entry.publication.authors) ? entry.publication.authors : [],
    },
  };
}

/**
 * Safely merges freshly enriched external metadata into an existing LibraryEntry
 * WITHOUT overwriting personal notes, tags, favorites, importance, reading status,
 * savedAt timestamp, or deletion state.
 */
export function mergeEnrichmentIntoLibraryEntry(
  existing: LibraryEntry,
  incoming: Publication
): LibraryEntry {
  const mergedPub = mergeTwoPublications(existing.publication, incoming);
  return {
    ...existing,
    publication: {
      ...mergedPub,
      enriched: existing.publication.enriched || incoming.enriched,
      enrichedAt: incoming.enrichedAt ?? existing.publication.enrichedAt,
      enrichmentProviders: Array.from(
        new Set([
          ...(existing.publication.enrichmentProviders ?? []),
          ...(incoming.enrichmentProviders ?? []),
        ])
      ),
      icite: incoming.icite ?? existing.publication.icite,
      references:
        (incoming.references?.length ?? 0) >= (existing.publication.references?.length ?? 0)
          ? incoming.references
          : existing.publication.references,
      citingPapers:
        (incoming.citingPapers?.length ?? 0) >= (existing.publication.citingPapers?.length ?? 0)
          ? incoming.citingPapers
          : existing.publication.citingPapers,
      relatedPapers:
        (incoming.relatedPapers?.length ?? 0) >= (existing.publication.relatedPapers?.length ?? 0)
          ? incoming.relatedPapers
          : existing.publication.relatedPapers,
    },
    updatedAt: new Date().toISOString(),
  };
}

export async function loadWorkspace(): Promise<PersistedWorkspace> {
  const [rawLibrary, rawProjects, rawTracked, rawPrefs, rawRecent] = await Promise.all([
    idbGet<LibraryEntry[]>('library'),
    idbGet<ResearchProject[]>('projects'),
    idbGet<TrackedSearch[]>('trackedSearches'),
    idbGet<UserPreferences>('preferences'),
    idbGet<string[]>('recentQueries'),
  ]);

  const library = Array.isArray(rawLibrary) ? rawLibrary.map(migrateLibraryEntry) : [];
  const projects = Array.isArray(rawProjects) ? rawProjects : [];
  const trackedSearches = Array.isArray(rawTracked) ? rawTracked : [];
  const preferences: UserPreferences = {
    ...DEFAULT_PREFERENCES,
    ...(rawPrefs ?? {}),
    defaultProviders:
      Array.isArray(rawPrefs?.defaultProviders) && rawPrefs.defaultProviders.length > 0
        ? rawPrefs.defaultProviders
        : DEFAULT_LITERATURE_PROVIDERS,
    lastSchemaVersion: CURRENT_SCHEMA_VERSION,
  };
  const recentQueries = Array.isArray(rawRecent) ? rawRecent : [];

  return { library, projects, trackedSearches, preferences, recentQueries };
}

export async function saveLibrary(library: LibraryEntry[]): Promise<void> {
  await idbSet('library', library);
}

export async function saveProjects(projects: ResearchProject[]): Promise<void> {
  await idbSet('projects', projects);
}

export async function saveTrackedSearches(tracked: TrackedSearch[]): Promise<void> {
  await idbSet('trackedSearches', tracked);
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  await idbSet('preferences', prefs);
}

export async function saveRecentQueries(queries: string[]): Promise<void> {
  await idbSet('recentQueries', queries.slice(0, 20));
}

export function createBackupPayload(workspace: PersistedWorkspace): BackupPayload {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'Meridian Scholar',
    library: workspace.library,
    projects: workspace.projects,
    trackedSearches: workspace.trackedSearches,
    preferences: workspace.preferences,
    recentQueries: workspace.recentQueries,
  };
}

export function validateBackupPayload(data: unknown): { ok: true; payload: BackupPayload } | { ok: false; error: string } {
  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'Backup file is not a valid JSON object.' };
  }
  const obj = data as Partial<BackupPayload>;
  if (!Array.isArray(obj.library) || !Array.isArray(obj.projects) || !Array.isArray(obj.trackedSearches)) {
    return { ok: false, error: 'Backup file is missing required library, projects, or trackedSearches arrays.' };
  }
  return {
    ok: true,
    payload: {
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      app: 'Meridian Scholar',
      library: obj.library.map(migrateLibraryEntry),
      projects: obj.projects,
      trackedSearches: obj.trackedSearches,
      preferences: { ...DEFAULT_PREFERENCES, ...(obj.preferences ?? {}) },
      recentQueries: Array.isArray(obj.recentQueries) ? obj.recentQueries : [],
    },
  };
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
