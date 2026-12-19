import { useState } from 'react';
import { ExternalLink, Loader2, Search } from 'lucide-react';
import {
  ClinicalTrialRecord,
  ResearchDataset,
  ResearchGrant,
  ResearchSoftware,
} from '../types/research';
import {
  searchClinicalTrials,
  searchDatasets,
  searchGrants,
  searchSoftware,
} from '../lib/apiClient';
import { formatCurrency, formatNumber, providerLabel } from './formatters';

type OutputTab = 'datasets' | 'software' | 'grants' | 'trials';

const TAB_EXAMPLES: Record<OutputTab, string[]> = {
  datasets: ['climate temperature', 'single cell RNA', 'protein folding'],
  software: ['bioinformatics pipeline', 'quantum simulation', 'molecular dynamics'],
  grants: ['alzheimer biomarker', 'renewable battery storage', 'antibiotic resistance'],
  trials: ['mRNA vaccine', 'CRISPR sickle cell', 'type 2 diabetes'],
};

export function ExploreOutputsView() {
  const [tab, setTab] = useState<OutputTab>('datasets');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [datasets, setDatasets] = useState<ResearchDataset[] | null>(null);
  const [software, setSoftware] = useState<ResearchSoftware[] | null>(null);
  const [grants, setGrants] = useState<ResearchGrant[] | null>(null);
  const [trials, setTrials] = useState<ClinicalTrialRecord[] | null>(null);
  const [statuses, setStatuses] = useState<Array<{ source: string; status: string; count: number; error?: string }>>([]);

  const execute = async (targetTab: OutputTab, rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      if (targetTab === 'datasets') {
        const res = await searchDatasets(q, 12);
        setDatasets(res.items);
        setStatuses(res.statuses);
      } else if (targetTab === 'software') {
        const res = await searchSoftware(q, 12);
        setSoftware(res.items);
        setStatuses(res.statuses);
      } else if (targetTab === 'grants') {
        const res = await searchGrants(q, 12);
        setGrants(res.items);
        setStatuses(res.statuses);
      } else {
        const res = await searchClinicalTrials(q, 15);
        setTrials(res.items);
        setStatuses([{ source: 'ClinicalTrials.gov v2', status: res.status, count: res.items.length, error: res.error }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discovery query failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation + search bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950 w-fit">
          {(
            [
              ['datasets', 'Datasets'],
              ['software', 'Software & Code'],
              ['grants', 'Grants & Funding'],
              ['trials', 'Clinical Trials'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setStatuses([]);
                setError(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void execute(tab, query);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label={`Search ${tab}`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'datasets'
                  ? 'Search DataCite, Zenodo, Figshare, and Dryad datasets…'
                  : tab === 'software'
                    ? 'Search GitHub repositories and Zenodo software releases…'
                    : tab === 'grants'
                      ? 'Search NIH RePORTER & OpenAIRE (incl. CORDIS) funded projects…'
                      : 'Search ClinicalTrials.gov v2 studies, conditions, or interventions…'
              }
              className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Explore
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Examples:</span>
          {TAB_EXAMPLES[tab].map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setQuery(ex);
                void execute(tab, ex);
              }}
              className="text-blue-700 hover:underline dark:text-blue-400"
            >
              {ex}
            </button>
          ))}
        </div>

        {statuses.length > 0 && (
          <div className="border-t border-slate-200 pt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            {statuses.map((s) => (
              <span key={s.source}>
                {s.source}:{' '}
                <span className="font-mono tabular-nums">
                  {s.status === 'error' ? `error (${s.error})` : `${s.count}`}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      {/* DATASETS */}
      {tab === 'datasets' && datasets && (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
          {datasets.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No datasets found for this query.</p>
          ) : (
            datasets.map((d) => (
              <article key={d.id} className="p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{providerLabel(d.repository)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{d.resourceType}</span>
                  {d.year && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{d.year}</span>
                    </>
                  )}
                  {d.license && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{d.license}</span>
                    </>
                  )}
                </div>
                <h3 className="font-serif text-base font-semibold text-slate-900 dark:text-slate-100">
                  <a href={d.url} target="_blank" rel="noopener noreferrer" className="hover:text-blue-700 dark:hover:text-blue-400">
                    {d.title}
                  </a>
                </h3>
                {d.authors.length > 0 && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{d.authors.slice(0, 5).join(', ')}</p>
                )}
                {d.description && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2 max-w-[75ch]">
                    {d.description}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 text-xs font-mono text-slate-500 pt-0.5 tabular-nums">
                  {d.doi && <span>DOI {d.doi}</span>}
                  {d.downloads !== undefined && <span>{formatNumber(d.downloads)} downloads</span>}
                  <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-sans text-blue-700 hover:underline dark:text-blue-400">
                    Open repository <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* SOFTWARE */}
      {tab === 'software' && software && (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
          {software.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No software repositories found.</p>
          ) : (
            software.map((s) => (
              <article key={s.id} className="p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{providerLabel(s.source)}</span>
                  {s.language && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{s.language}</span>
                    </>
                  )}
                  {s.stars !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatNumber(s.stars)} stars</span>
                    </>
                  )}
                  {s.license && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{s.license}</span>
                    </>
                  )}
                  {s.updatedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Updated {s.updatedAt}</span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:text-blue-700 dark:hover:text-blue-400 inline-flex items-center gap-1.5">
                    {s.name}
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </a>
                </h3>
                {s.description && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-[75ch]">{s.description}</p>
                )}
                {s.doi && <p className="text-xs font-mono text-slate-500">DOI {s.doi}</p>}
              </article>
            ))
          )}
        </div>
      )}

      {/* GRANTS */}
      {tab === 'grants' && grants && (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
          {grants.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No grants found for this query.</p>
          ) : (
            grants.map((g) => (
              <article key={g.id} className="p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{g.agency}</span>
                  {g.projectNumber && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{g.projectNumber}</span>
                    </>
                  )}
                  {g.amount !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(g.amount, g.currency)}
                      </span>
                    </>
                  )}
                  {g.startDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {g.startDate}{g.endDate ? ` → ${g.endDate}` : ''}
                      </span>
                    </>
                  )}
                </div>
                <h3 className="font-serif text-base font-semibold text-slate-900 dark:text-slate-100">
                  {g.url ? (
                    <a href={g.url} target="_blank" rel="noopener noreferrer" className="hover:text-blue-700 dark:hover:text-blue-400">
                      {g.title}
                    </a>
                  ) : (
                    g.title
                  )}
                </h3>
                {(g.principalInvestigators.length > 0 || g.organization) && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {g.principalInvestigators.join(', ')}
                    {g.organization ? ` · ${g.organization}` : ''}
                  </p>
                )}
                {g.abstract && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-3 max-w-[75ch]">
                    {g.abstract}
                  </p>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* CLINICAL TRIALS */}
      {tab === 'trials' && trials && (
        <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
          {trials.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No clinical trials found.</p>
          ) : (
            trials.map((tr) => (
              <article key={tr.nctId} className="p-4 sm:p-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{tr.nctId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-blue-700 dark:text-blue-400">{tr.status.replace(/_/g, ' ')}</span>
                  {tr.phase && tr.phase.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{tr.phase.join(', ')}</span>
                    </>
                  )}
                  {tr.enrollment !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">n={formatNumber(tr.enrollment)}</span>
                    </>
                  )}
                </div>
                <h3 className="font-serif text-base font-semibold text-slate-900 dark:text-slate-100">
                  <a href={tr.url} target="_blank" rel="noopener noreferrer" className="hover:text-blue-700 dark:hover:text-blue-400">
                    {tr.title}
                  </a>
                </h3>
                {tr.conditions.length > 0 && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Conditions: {tr.conditions.join(', ')}
                    {tr.sponsor ? ` · Sponsor: ${tr.sponsor}` : ''}
                  </p>
                )}
                {tr.briefSummary && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2 max-w-[75ch]">
                    {tr.briefSummary}
                  </p>
                )}
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
