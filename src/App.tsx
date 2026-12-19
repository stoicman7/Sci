/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Compass,
  FolderKanban,
  Layers,
  Menu,
  Moon,
  Network,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {
  BackupPayload,
  FederatedSearchResponse,
  LibraryEntry,
  ProjectPublicationLink,
  ProjectType,
  Publication,
  ResearchProject,
  SearchQuery,
  ServerCapabilities,
  TrackedSearch,
  UserPreferences,
} from './types/research';
import {
  createBackupPayload,
  DEFAULT_LITERATURE_PROVIDERS,
  DEFAULT_PREFERENCES,
  downloadTextFile,
  loadWorkspace,
  mergeEnrichmentIntoLibraryEntry,
  saveLibrary,
  savePreferences,
  saveProjects,
  saveRecentQueries,
  saveTrackedSearches,
} from './lib/storage';
import { deduplicatePublications } from './lib/dedup';
import { normalizeTitleKey } from './lib/normalize';
import { fetchCapabilities, runFederatedSearch } from './lib/apiClient';
import { SearchView } from './components/SearchView';
import { LibraryView } from './components/LibraryView';
import { ProjectsView } from './components/ProjectsView';
import { MonitoringView } from './components/MonitoringView';
import { ExploreOutputsView } from './components/ExploreOutputsView';
import { PeopleConceptsView } from './components/PeopleConceptsView';
import { IntegrationsAuditView } from './components/IntegrationsAuditView';
import { SettingsView } from './components/SettingsView';
import { PublicationDrawer } from './components/PublicationDrawer';
import { AddToProjectModal } from './components/AddToProjectModal';

type ViewId =
  | 'search'
  | 'library'
  | 'projects'
  | 'monitoring'
  | 'outputs'
  | 'people'
  | 'audit'
  | 'settings';

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: typeof Search }> = [
  { id: 'search', label: 'Literature Search', icon: Search },
  { id: 'library', label: 'Personal Library', icon: BookOpen },
  { id: 'projects', label: 'Projects & Reviews', icon: FolderKanban },
  { id: 'monitoring', label: 'Tracked Searches', icon: Bell },
  { id: 'outputs', label: 'Datasets & Outputs', icon: Compass },
  { id: 'people', label: 'People & Concepts', icon: Network },
  { id: 'audit', label: 'APIs & Audit Log', icon: Layers },
  { id: 'settings', label: 'Data & Settings', icon: Settings },
];

const VIEW_TITLES: Record<ViewId, { title: string; subtitle: string }> = {
  search: { title: 'Literature Search', subtitle: 'Federated discovery across 10 scholarly databases' },
  library: { title: 'Personal Library', subtitle: 'Local-first saved publications, notes, tags & reading queue' },
  projects: { title: 'Projects & Reviews', subtitle: 'Systematic review screening & independent project collections' },
  monitoring: { title: 'Tracked Searches', subtitle: 'Persistent-ID new publication monitoring & history' },
  outputs: { title: 'Datasets & Outputs', subtitle: 'Datasets, software, research grants & clinical trials' },
  people: { title: 'People & Concepts', subtitle: 'ORCID researchers, ROR institutions, topics, PubChem & UniProt' },
  audit: { title: 'APIs & Audit Log', subtitle: 'Live capabilities, honest integration notes & 20 review cycles' },
  settings: { title: 'Data & Settings', subtitle: 'Preferences, dual-theme display & JSON backup/restore' },
};

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<ViewId>('search');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Persisted workspace state
  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  const [projects, setProjects] = useState<ResearchProject[]>([]);
  const [trackedSearches, setTrackedSearches] = useState<TrackedSearch[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);

  // Search state
  const [queryState, setQueryState] = useState<SearchQuery>({
    query: '',
    field: 'all',
    sort: 'relevance',
    providers: DEFAULT_LITERATURE_PROVIDERS,
    page: 1,
    perProviderLimit: 12,
    openAccessOnly: false,
    documentType: 'all',
  });
  const [searchResponse, setSearchResponse] = useState<FederatedSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Overlays & toast
  const [inspectedPub, setInspectedPub] = useState<Publication | null>(null);
  const [projectModalPub, setProjectModalPub] = useState<Publication | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  // Hydrate persisted data from IndexedDB/localStorage + fetch server capabilities
  useEffect(() => {
    void loadWorkspace().then((ws) => {
      setLibrary(ws.library);
      setProjects(ws.projects);
      setTrackedSearches(ws.trackedSearches);
      setPreferences(ws.preferences);
      setRecentQueries(ws.recentQueries);
      setQueryState((prev) => ({
        ...prev,
        providers: ws.preferences.defaultProviders,
        sort: ws.preferences.defaultSort,
      }));
      setHydrated(true);
    });
    void fetchCapabilities().then(setCapabilities).catch(() => {});
  }, []);

  // Sync Tailwind dark class cleanly on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [preferences.theme]);

  // Persist changes after hydration
  useEffect(() => {
    if (hydrated) void saveLibrary(library);
  }, [library, hydrated]);

  useEffect(() => {
    if (hydrated) void saveProjects(projects);
  }, [projects, hydrated]);

  useEffect(() => {
    if (hydrated) void saveTrackedSearches(trackedSearches);
  }, [trackedSearches, hydrated]);

  useEffect(() => {
    if (hydrated) void savePreferences(preferences);
  }, [preferences, hydrated]);

  useEffect(() => {
    if (hydrated) void saveRecentQueries(recentQueries);
  }, [recentQueries, hydrated]);

  const libraryMap = useMemo(() => {
    const m = new Map<string, LibraryEntry>();
    for (const e of library) m.set(e.publicationId, e);
    return m;
  }, [library]);

  const activeLibraryCount = useMemo(
    () => library.filter((e) => !e.deletedAt).length,
    [library]
  );

  const unreadNewTotal = useMemo(
    () => trackedSearches.reduce((sum, t) => sum + t.unreadNewIds.length, 0),
    [trackedSearches]
  );

  // Execute federated search
  const executeSearch = async (override?: SearchQuery, append = false) => {
    const q = override ?? queryState;
    if (q.query.trim().length < 2) return;
    setSearchLoading(true);
    setSearchError(null);
    setQueryState(q);
    try {
      const res = await runFederatedSearch(q);
      if (append && searchResponse) {
        const combined = deduplicatePublications([...searchResponse.results, ...res.results]);
        setSearchResponse({
          ...res,
          results: combined.merged,
          totalMerged: combined.merged.length,
          totalRaw: searchResponse.totalRaw + res.totalRaw,
          duplicatesRemoved: searchResponse.duplicatesRemoved + combined.duplicatesRemoved,
        });
      } else {
        setSearchResponse(res);
      }
      setRecentQueries((prev) => [q.query.trim(), ...prev.filter((r) => r !== q.query.trim())].slice(0, 15));
      // Refresh cache stats quietly
      void fetchCapabilities().then(setCapabilities).catch(() => {});
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Federated search failed.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleToggleSave = (pub: Publication) => {
    setLibrary((prev) => {
      const existing = prev.find((e) => e.publicationId === pub.id);
      const now = new Date().toISOString();
      if (existing && !existing.deletedAt) {
        showToast('Moved to library trash');
        return prev.map((e) =>
          e.publicationId === pub.id ? { ...e, deletedAt: now, updatedAt: now } : e
        );
      }
      if (existing && existing.deletedAt) {
        showToast('Restored to library');
        return prev.map((e) =>
          e.publicationId === pub.id ? { ...e, deletedAt: undefined, updatedAt: now } : e
        );
      }
      showToast('Saved to personal library');
      const entry: LibraryEntry = {
        publicationId: pub.id,
        publication: pub,
        savedAt: now,
        updatedAt: now,
        isFavorite: false,
        isImportant: false,
        readingStatus: 'unread',
        tags: [],
        notes: '',
      };
      return [entry, ...prev];
    });
  };

  const handleUpdateLibraryMeta = (
    publicationId: string,
    patch: Partial<Pick<LibraryEntry, 'isFavorite' | 'isImportant' | 'readingStatus' | 'notes' | 'tags'>>
  ) => {
    setLibrary((prev) =>
      prev.map((e) =>
        e.publicationId === publicationId
          ? { ...e, ...patch, updatedAt: new Date().toISOString() }
          : e
      )
    );
  };

  const handleToggleFavorite = (publicationId: string) => {
    setLibrary((prev) =>
      prev.map((e) =>
        e.publicationId === publicationId
          ? { ...e, isFavorite: !e.isFavorite, updatedAt: new Date().toISOString() }
          : e
      )
    );
  };

  const handleRestoreEntry = (publicationId: string) => {
    setLibrary((prev) =>
      prev.map((e) =>
        e.publicationId === publicationId
          ? { ...e, deletedAt: undefined, updatedAt: new Date().toISOString() }
          : e
      )
    );
    showToast('Publication restored');
  };

  const handlePermanentDelete = (publicationId: string) => {
    setLibrary((prev) => prev.filter((e) => e.publicationId !== publicationId));
    showToast('Permanently deleted');
  };

  const handleEnriched = (updated: Publication) => {
    setInspectedPub(updated);
    // Preserve personal library fields strictly during enrichment
    setLibrary((prev) =>
      prev.map((e) =>
        e.publicationId === updated.id ||
        (updated.identifiers.doi && e.publication.identifiers.doi === updated.identifiers.doi)
          ? mergeEnrichmentIntoLibraryEntry(e, updated)
          : e
      )
    );
    // Also reflect enrichment in live search results list
    setSearchResponse((prev) =>
      prev
        ? {
            ...prev,
            results: prev.results.map((r) => (r.id === updated.id ? updated : r)),
          }
        : null
    );
  };

  // Projects & Systematic Reviews
  const handleCreateProject = (data: {
    name: string;
    description: string;
    type: ProjectType;
    researchQuestion?: string;
    inclusionCriteria?: string;
    exclusionCriteria?: string;
  }) => {
    const now = new Date().toISOString();
    const project: ResearchProject = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...data,
      createdAt: now,
      updatedAt: now,
      items: [],
    };
    setProjects((prev) => [project, ...prev]);
    showToast(`Created "${data.name}"`);
    return project;
  };

  const handleAddToProject = (projectId: string, pub: Publication) => {
    const now = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        if (p.items.some((i) => i.publicationId === pub.id)) {
          showToast('Already in project');
          return p;
        }
        const link: ProjectPublicationLink = {
          publicationId: pub.id,
          addedAt: now,
          decision: 'pending',
          stage: 'identification',
          screeningNotes: '',
          labels: [],
          publicationSnapshot: pub,
        };
        showToast(`Added to "${p.name}"`);
        return { ...p, updatedAt: now, items: [link, ...p.items] };
      })
    );
  };

  const handleCreateAndAdd = (projectName: string, pub: Publication) => {
    const proj = handleCreateProject({
      name: projectName,
      description: '',
      type: 'systematic-review',
    });
    handleAddToProject(proj.id, pub);
  };

  const handleUpdateProjectLink = (
    projectId: string,
    publicationId: string,
    patch: Partial<Pick<ProjectPublicationLink, 'decision' | 'stage' | 'exclusionReason' | 'screeningNotes' | 'rating' | 'labels'>>
  ) => {
    const now = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          updatedAt: now,
          items: p.items.map((item) =>
            item.publicationId === publicationId
              ? { ...item, ...patch, reviewedAt: patch.decision ? now : item.reviewedAt }
              : item
          ),
        };
      })
    );
  };

  const handleRemoveFromProject = (projectId: string, publicationId: string) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? { ...p, updatedAt: new Date().toISOString(), items: p.items.filter((i) => i.publicationId !== publicationId) }
          : p
      )
    );
    showToast('Removed from project (library untouched)');
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    showToast('Project deleted');
  };

  // Tracked searches
  const handleTrackSearch = (sq: SearchQuery, label: string, currentResults: Publication[]) => {
    const now = new Date().toISOString();
    const seenIds = new Set<string>();
    const seenTitleKeys = new Set<string>();
    for (const pub of currentResults) {
      seenIds.add(pub.id);
      if (pub.identifiers.doi) seenIds.add(`doi:${pub.identifiers.doi.toLowerCase()}`);
      if (pub.identifiers.pmid) seenIds.add(`pmid:${pub.identifiers.pmid}`);
      if (pub.identifiers.arxivId) seenIds.add(`arxiv:${pub.identifiers.arxivId.toLowerCase()}`);
      seenTitleKeys.add(`${normalizeTitleKey(pub.title)}::${pub.year ?? 'nd'}`);
    }
    const newTracked: TrackedSearch = {
      id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      searchQuery: { ...sq, page: 1 },
      createdAt: now,
      lastCheckedAt: currentResults.length > 0 ? now : undefined,
      seenIds: Array.from(seenIds),
      seenTitleKeys: Array.from(seenTitleKeys),
      unreadNewIds: [],
      recentNewPublications: [],
      history: currentResults.length > 0
        ? [{ checkedAt: now, totalFound: currentResults.length, newCount: 0, newPublicationIds: [], providerErrors: [] }]
        : [],
    };
    setTrackedSearches((prev) => [newTracked, ...prev]);
    showToast(`Tracking "${label}"`);
  };

  const handleExportBackup = () => {
    const payload = createBackupPayload({
      library,
      projects,
      trackedSearches,
      preferences,
      recentQueries,
    });
    downloadTextFile(
      `meridian-scholar-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    showToast('Backup downloaded');
  };

  const handleImportBackup = (payload: BackupPayload) => {
    setLibrary(payload.library);
    setProjects(payload.projects);
    setTrackedSearches(payload.trackedSearches);
    setPreferences(payload.preferences);
    setRecentQueries(payload.recentQueries);
  };

  const handleLookupDoi = (doi: string) => {
    const next: SearchQuery = { ...queryState, query: doi, field: 'doi', page: 1 };
    setView('search');
    void executeSearch(next, false);
  };

  const handleJumpLiteratureSearch = (q: string) => {
    const next: SearchQuery = { ...queryState, query: q, field: 'all', page: 1 };
    setView('search');
    void executeSearch(next, false);
  };

  const currentMeta = VIEW_TITLES[view];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[244px] lg:flex-col lg:shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-16 items-center px-5 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setView('search')}
            className="text-left font-serif text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
          >
            Meridian Scholar
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            const count =
              item.id === 'library'
                ? activeLibraryCount
                : item.id === 'projects'
                  ? projects.length
                  : item.id === 'monitoring'
                    ? unreadNewTotal
                    : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-400'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {count > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      item.id === 'monitoring'
                        ? 'font-semibold text-blue-700 dark:text-blue-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() =>
              setPreferences((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
            }
            className="flex w-full items-center justify-between rounded-md px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <span>{preferences.theme === 'dark' ? 'Light appearance' : 'Dark appearance'}</span>
            {preferences.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </aside>

      {/* Mobile Nav Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
            <div className="flex h-14 items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
              <span className="font-serif text-lg font-bold">Meridian Scholar</span>
              <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium ${
                      view === item.id
                        ? 'bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (strict single-row contract) */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 sm:px-6 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentMeta.title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
                {currentMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {view !== 'search' ? (
              <button
                type="button"
                onClick={() => setView('search')}
                className="rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                New search
              </button>
            ) : (
              <button
                type="button"
                onClick={handleExportBackup}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Export backup
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-[1160px] px-4 sm:px-6 py-6">
          {view === 'search' && (
            <SearchView
              queryState={queryState}
              response={searchResponse}
              loading={searchLoading}
              error={searchError}
              libraryMap={libraryMap}
              recentQueries={recentQueries}
              onQueryChange={setQueryState}
              onExecuteSearch={executeSearch}
              onInspect={setInspectedPub}
              onToggleSave={handleToggleSave}
              onToggleFavorite={handleToggleFavorite}
              onAddToProject={setProjectModalPub}
              onTrackSearch={handleTrackSearch}
            />
          )}

          {view === 'library' && (
            <LibraryView
              library={library}
              onInspect={setInspectedPub}
              onToggleSave={handleToggleSave}
              onToggleFavorite={handleToggleFavorite}
              onAddToProject={setProjectModalPub}
              onRestoreEntry={handleRestoreEntry}
              onPermanentDelete={handlePermanentDelete}
              onNavigateSearch={() => setView('search')}
            />
          )}

          {view === 'projects' && (
            <ProjectsView
              projects={projects}
              library={library}
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
              onAddLibraryItemToProject={handleAddToProject}
              onUpdateLink={handleUpdateProjectLink}
              onRemoveFromProject={handleRemoveFromProject}
              onInspect={setInspectedPub}
            />
          )}

          {view === 'monitoring' && (
            <MonitoringView
              trackedSearches={trackedSearches}
              onUpdateTracked={(updated) =>
                setTrackedSearches((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
              }
              onDeleteTracked={(id) => {
                setTrackedSearches((prev) => prev.filter((t) => t.id !== id));
                showToast('Tracked search deleted');
              }}
              onInspect={setInspectedPub}
              onNavigateSearch={() => setView('search')}
            />
          )}

          {view === 'outputs' && <ExploreOutputsView />}

          {view === 'people' && (
            <PeopleConceptsView onSearchLiterature={handleJumpLiteratureSearch} />
          )}

          {view === 'audit' && <IntegrationsAuditView capabilities={capabilities} />}

          {view === 'settings' && (
            <SettingsView
              preferences={preferences}
              stats={{
                libraryCount: activeLibraryCount,
                projectCount: projects.length,
                trackedCount: trackedSearches.length,
              }}
              onUpdatePreferences={(patch) => setPreferences((p) => ({ ...p, ...patch }))}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </main>
      </div>

      {/* Publication Investigation Slide-Over Drawer */}
      <PublicationDrawer
        publication={inspectedPub}
        libraryEntry={inspectedPub ? libraryMap.get(inspectedPub.id) : undefined}
        projects={projects}
        defaultCitationFormat={preferences.citationFormat}
        autoEnrich={preferences.autoEnrichOnInspect}
        onClose={() => setInspectedPub(null)}
        onEnriched={handleEnriched}
        onToggleSave={handleToggleSave}
        onUpdateLibraryMeta={handleUpdateLibraryMeta}
        onAddToProject={handleAddToProject}
        onLookupDoi={handleLookupDoi}
      />

      {/* Add-to-Project Modal */}
      <AddToProjectModal
        publication={projectModalPub}
        projects={projects}
        onClose={() => setProjectModalPub(null)}
        onAdd={handleAddToProject}
        onCreateAndAdd={handleCreateAndAdd}
      />

      {/* Restrained toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-md border border-slate-800 bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
