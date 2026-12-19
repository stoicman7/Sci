import { useState } from 'react';
import {
  AlertCircle,
  BellPlus,
  Download,
  Loader2,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DocumentType,
  FederatedSearchResponse,
  LibraryEntry,
  LiteratureProviderId,
  Publication,
  SearchQuery,
} from '../types/research';
import { DEFAULT_LITERATURE_PROVIDERS } from '../lib/storage';
import { exportPublicationsToCsv } from '../lib/citations';
import { downloadTextFile } from '../lib/storage';
import { formatNumber, providerLabel } from './formatters';
import { PublicationRow } from './PublicationRow';

interface SearchViewProps {
  queryState: SearchQuery;
  response: FederatedSearchResponse | null;
  loading: boolean;
  error: string | null;
  libraryMap: Map<string, LibraryEntry>;
  recentQueries: string[];
  onQueryChange: (next: SearchQuery) => void;
  onExecuteSearch: (override?: SearchQuery, append?: boolean) => void;
  onInspect: (pub: Publication) => void;
  onToggleSave: (pub: Publication) => void;
  onToggleFavorite: (pubId: string) => void;
  onAddToProject: (pub: Publication) => void;
  onTrackSearch: (query: SearchQuery, label: string, currentResults: Publication[]) => void;
}

const EXAMPLE_QUERIES = [
  'CRISPR base editing',
  'quantum error correction',
  'perovskite solar cells stability',
  'microbiome gut brain axis',
  'climate tipping points',
  'transformer interpretability',
];

export function SearchView({
  queryState,
  response,
  loading,
  error,
  libraryMap,
  recentQueries,
  onQueryChange,
  onExecuteSearch,
  onInspect,
  onToggleSave,
  onToggleFavorite,
  onAddToProject,
  onTrackSearch,
}: SearchViewProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [trackSavedMsg, setTrackSavedMsg] = useState<string | null>(null);
  const [localFilter, setLocalFilter] = useState('');
  const [sourceFacet, setSourceFacet] = useState<string>('all');

  const toggleProvider = (id: LiteratureProviderId) => {
    const exists = queryState.providers.includes(id);
    if (exists && queryState.providers.length === 1) return; // keep at least 1
    const next = exists
      ? queryState.providers.filter((p) => p !== id)
      : [...queryState.providers, id];
    onQueryChange({ ...queryState, providers: next });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSourceFacet('all');
    onExecuteSearch({ ...queryState, page: 1 }, false);
  };

  const handleTrack = () => {
    if (!queryState.query.trim()) return;
    onTrackSearch(queryState, queryState.query.trim(), response?.results ?? []);
    setTrackSavedMsg('Added to Monitoring');
    setTimeout(() => setTrackSavedMsg(null), 2200);
  };

  const displayedResults = (response?.results ?? []).filter((pub) => {
    if (sourceFacet !== 'all' && !pub.sources.includes(sourceFacet as LiteratureProviderId)) {
      return false;
    }
    if (localFilter.trim()) {
      const term = localFilter.toLowerCase();
      return (
        pub.title.toLowerCase().includes(term) ||
        (pub.journal ?? '').toLowerCase().includes(term) ||
        pub.authors.some((a) => a.name.toLowerCase().includes(term)) ||
        (pub.identifiers.doi ?? '').toLowerCase().includes(term)
      );
    }
    return true;
  });

  const okProviders = response?.providerStatuses.filter((s) => s.status === 'ok').length ?? 0;
  const errProviders = response?.providerStatuses.filter((s) => s.status === 'error') ?? [];

  return (
    <div className="space-y-6">
      {/* Unified Search Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Scientific literature search query"
              value={queryState.query}
              onChange={(e) => onQueryChange({ ...queryState, query: e.target.value })}
              placeholder="Search titles, authors, keywords, or paste a DOI across 10 databases…"
              className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Search field"
            value={queryState.field}
            onChange={(e) =>
              onQueryChange({ ...queryState, field: e.target.value as SearchQuery['field'] })
            }
            className="rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All fields</option>
            <option value="title">Title</option>
            <option value="author">Author</option>
            <option value="journal">Journal</option>
            <option value="doi">DOI</option>
            <option value="keyword">Keyword</option>
          </select>

          <button
            type="submit"
            disabled={loading || queryState.query.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {loading ? 'Searching…' : 'Search'}
          </button>
        </div>

        {/* Controls row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-blue-700 dark:text-slate-300 dark:hover:text-blue-400"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters & providers ({queryState.providers.length}/10)
            </button>

            <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>

            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(queryState.openAccessOnly)}
                onChange={(e) => onQueryChange({ ...queryState, openAccessOnly: e.target.checked })}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Open access only
            </label>

            <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>

            <select
              aria-label="Sort results"
              value={queryState.sort}
              onChange={(e) => {
                const next = { ...queryState, sort: e.target.value as SearchQuery['sort'], page: 1 };
                onQueryChange(next);
                if (response) onExecuteSearch(next, false);
              }}
              className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="citations">Sort: Most cited</option>
            </select>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {queryState.query.trim().length >= 2 && (
              <button
                type="button"
                onClick={handleTrack}
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400 whitespace-nowrap"
              >
                <BellPlus className="h-3.5 w-3.5" />
                {trackSavedMsg ?? 'Track search'}
              </button>
            )}
            {displayedResults.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `meridian-search-${Date.now()}.csv`,
                    exportPublicationsToCsv(displayedResults),
                    'text/csv;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
          </div>
        </div>

        {/* Expandable Filters & Provider Selection */}
        {filtersOpen && (
          <div className="border-t border-slate-200 pt-4 space-y-4 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">Year from</span>
                <input
                  type="number"
                  min={1800}
                  max={2100}
                  value={queryState.yearFrom ?? ''}
                  onChange={(e) =>
                    onQueryChange({
                      ...queryState,
                      yearFrom: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder="e.g. 2019"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">Year to</span>
                <input
                  type="number"
                  min={1800}
                  max={2100}
                  value={queryState.yearTo ?? ''}
                  onChange={(e) =>
                    onQueryChange({
                      ...queryState,
                      yearTo: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder="e.g. 2026"
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">Document type</span>
                <select
                  value={queryState.documentType ?? 'all'}
                  onChange={(e) =>
                    onQueryChange({
                      ...queryState,
                      documentType: e.target.value as DocumentType | 'all',
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="all">All types</option>
                  <option value="journal-article">Journal article</option>
                  <option value="preprint">Preprint</option>
                  <option value="review">Review</option>
                  <option value="conference-paper">Conference paper</option>
                  <option value="book-chapter">Book chapter</option>
                  <option value="book">Book</option>
                  <option value="thesis">Thesis</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">Per provider</span>
                <select
                  value={queryState.perProviderLimit}
                  onChange={(e) =>
                    onQueryChange({ ...queryState, perProviderLimit: Number(e.target.value) })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={8}>8</option>
                  <option value={12}>12</option>
                  <option value={20}>20</option>
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Active literature databases
                </span>
                <button
                  type="button"
                  onClick={() => onQueryChange({ ...queryState, providers: DEFAULT_LITERATURE_PROVIDERS })}
                  className="text-blue-700 hover:underline dark:text-blue-400"
                >
                  Select all 10
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {DEFAULT_LITERATURE_PROVIDERS.map((pid) => {
                  const active = queryState.providers.includes(pid);
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => toggleProvider(pid)}
                      aria-pressed={active}
                      className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                      }`}
                    >
                      {providerLabel(pid)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </form>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => onExecuteSearch(queryState, false)}
            className="text-xs font-semibold underline whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty initial state */}
      {!response && !loading && !error && (
        <div className="rounded-lg border border-slate-200 bg-white p-8 sm:p-10 dark:border-slate-800 dark:bg-slate-900 space-y-6">
          <div className="max-w-3xl space-y-2">
            <h2 className="font-serif text-2xl font-semibold text-slate-900 dark:text-slate-100 text-balance">
              Cross-disciplinary scientific literature intelligence
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 text-pretty">
              Search OpenAlex, Europe PMC, PubMed, Crossref, arXiv, bioRxiv, medRxiv, OpenAIRE, DOAJ, and HAL simultaneously. Records are normalized, deduplicated by persistent identifiers, screened for retractions, and enriched via NIH iCite, Unpaywall, OpenCitations, and Semantic Scholar.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Explore a live topic
            </p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLE_QUERIES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    const next = { ...queryState, query: example, page: 1 };
                    onQueryChange(next);
                    onExecuteSearch(next, false);
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>

          {recentQueries.length > 0 && (
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Recent searches</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {recentQueries.slice(0, 6).map((rq) => (
                  <button
                    key={rq}
                    type="button"
                    onClick={() => {
                      const next = { ...queryState, query: rq, page: 1 };
                      onQueryChange(next);
                      onExecuteSearch(next, false);
                    }}
                    className="text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {rq}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Loading skeletons */}
      {loading && !response && (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="p-5 space-y-2.5">
              <div className="h-3 w-40 rounded skeleton-shimmer" />
              <div className="h-5 w-3/4 rounded skeleton-shimmer" />
              <div className="h-3.5 w-1/2 rounded skeleton-shimmer" />
              <div className="h-3.5 w-full rounded skeleton-shimmer" />
            </div>
          ))}
        </div>
      )}

      {/* Results Area */}
      {response && (
        <div className="space-y-4">
          {/* Summary & Provider Breakdown */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-sm text-slate-700 dark:text-slate-300">
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatNumber(response.totalMerged)}
                </span>{' '}
                unique publications ({formatNumber(response.duplicatesRemoved)} duplicates merged from{' '}
                <span className="font-mono tabular-nums">{formatNumber(response.totalRaw)}</span> raw records ·{' '}
                <span className="font-mono tabular-nums">{okProviders}/{response.providerStatuses.length}</span> providers responded)
              </div>

              <input
                type="text"
                aria-label="Filter within current results"
                value={localFilter}
                onChange={(e) => setLocalFilter(e.target.value)}
                placeholder="Filter current results…"
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 w-full sm:w-56"
              />
            </div>

            {/* Interactive provider facet tabs */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setSourceFacet('all')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  sourceFacet === 'all'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                All ({response.totalMerged})
              </button>
              {response.providerStatuses.map((st) => (
                <button
                  key={st.provider}
                  type="button"
                  title={st.error || st.note || `${st.durationMs}ms${st.cached ? ' (cached)' : ''}`}
                  onClick={() => setSourceFacet(sourceFacet === st.provider ? 'all' : st.provider)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    sourceFacet === st.provider
                      ? 'bg-blue-700 text-white'
                      : st.status === 'error'
                        ? 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {providerLabel(st.provider)}{' '}
                  <span className="font-mono tabular-nums">
                    {st.status === 'error' ? '(err)' : `(${st.count})`}
                  </span>
                </button>
              ))}
            </div>

            {errProviders.length > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Partial outage isolated: {errProviders.map((e) => `${providerLabel(e.provider)} (${e.error})`).join('; ')}. Remaining providers returned normally.
              </p>
            )}
          </div>

          {/* Results List */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
            {displayedResults.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  No matching publications found.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Try broadening your query, clearing the local filter, or adjusting the year range.
                </p>
              </div>
            ) : (
              displayedResults.map((pub) => (
                <PublicationRow
                  key={pub.id}
                  publication={pub}
                  libraryEntry={libraryMap.get(pub.id)}
                  onInspect={onInspect}
                  onToggleSave={onToggleSave}
                  onToggleFavorite={onToggleFavorite}
                  onAddToProject={onAddToProject}
                />
              ))
            )}
          </div>

          {/* Pagination */}
          {response.results.length > 0 && (
            <div className="flex items-center justify-center pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => onExecuteSearch({ ...queryState, page: queryState.page + 1 }, true)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Load more results (page {queryState.page + 1})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
