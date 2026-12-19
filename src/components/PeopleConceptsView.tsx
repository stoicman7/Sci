import { useState } from 'react';
import { ExternalLink, Loader2, Search } from 'lucide-react';
import {
  ChemicalRecord,
  InstitutionProfile,
  ProteinRecord,
  ResearcherProfile,
  ScientificConcept,
} from '../types/research';
import { searchConcepts, searchResearchers } from '../lib/apiClient';
import { formatNumber, providerLabel } from './formatters';

type Mode = 'people' | 'knowledge';

interface PeopleConceptsViewProps {
  onSearchLiterature: (query: string) => void;
}

export function PeopleConceptsView({ onSearchLiterature }: PeopleConceptsViewProps) {
  const [mode, setMode] = useState<Mode>('people');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Array<{ source: string; status: string; count: number; error?: string }>>([]);

  const [researchers, setResearchers] = useState<ResearcherProfile[] | null>(null);
  const [institutions, setInstitutions] = useState<InstitutionProfile[] | null>(null);

  const [concepts, setConcepts] = useState<ScientificConcept[] | null>(null);
  const [chemicals, setChemicals] = useState<ChemicalRecord[] | null>(null);
  const [proteins, setProteins] = useState<ProteinRecord[] | null>(null);

  const execute = async (targetMode: Mode, rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      if (targetMode === 'people') {
        const res = await searchResearchers(q, 10);
        setResearchers(res.researchers);
        setInstitutions(res.institutions);
        setStatuses(res.statuses);
      } else {
        const res = await searchConcepts(q, 10);
        setConcepts(res.concepts);
        setChemicals(res.chemicals);
        setProteins(res.proteins);
        setStatuses(res.statuses);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  const primaryConcept = concepts?.[0];

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950 w-fit">
          <button
            type="button"
            onClick={() => {
              setMode('people');
              setStatuses([]);
              setError(null);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'people'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Researchers & Institutions
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('knowledge');
              setStatuses([]);
              setError(null);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'knowledge'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Concepts, Chemistry & Proteins
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void execute(mode, query);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label={mode === 'people' ? 'Search researchers and institutions' : 'Search concepts, chemicals, and proteins'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'people'
                  ? 'Search researchers (OpenAlex, ORCID) or institutions (ROR)…'
                  : 'Search scientific topics (OpenAlex), compounds (PubChem), or proteins (UniProt)…'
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
            Lookup
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Examples:</span>
          {(mode === 'people'
            ? ['Jennifer Doudna', 'MIT', 'ETH Zurich']
            : ['caffeine', 'cas9', 'superconductivity']
          ).map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setQuery(ex);
                void execute(mode, ex);
              }}
              className="text-blue-700 hover:underline dark:text-blue-400"
            >
              {ex}
            </button>
          ))}
        </div>

        {statuses.length > 0 && (
          <div className="border-t border-slate-200 pt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            {statuses.map((s) => (
              <span key={s.source}>
                {s.source}: <span className="font-mono tabular-nums">{s.status === 'error' ? 'error' : s.count}</span>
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

      {mode === 'people' && (researchers || institutions) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Researchers */}
          <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Researchers ({researchers?.length ?? 0})
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(researchers ?? []).length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No researchers matched.</p>
              ) : (
                (researchers ?? []).map((r) => (
                  <div key={r.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-sm text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-400"
                      >
                        {r.name}
                      </a>
                      <span className="text-[11px] font-mono text-slate-500">{providerLabel(r.source)}</span>
                    </div>
                    {r.affiliation && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {r.affiliation}
                        {r.country ? ` (${r.country})` : ''}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 text-xs font-mono text-slate-500 tabular-nums">
                      {r.worksCount !== undefined && <span>{formatNumber(r.worksCount)} works</span>}
                      {r.citedByCount !== undefined && <span>{formatNumber(r.citedByCount)} citations</span>}
                      {r.hIndex !== undefined && <span>h-index {r.hIndex}</span>}
                      {r.orcid && <span>ORCID {r.orcid}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSearchLiterature(r.name)}
                      className="pt-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Search publications by author
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Institutions */}
          <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Institutions — ROR ({institutions?.length ?? 0})
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(institutions ?? []).length === 0 ? (
                <p className="p-6 text-xs text-slate-500">No institutions matched.</p>
              ) : (
                (institutions ?? []).map((inst) => (
                  <div key={inst.id} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-slate-900 dark:text-slate-100">{inst.name}</span>
                      {inst.homepageUrl && (
                        <a
                          href={inst.homepageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline dark:text-blue-400 shrink-0"
                          aria-label={`Open ${inst.name} website`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {[inst.city, inst.country, inst.types.join(', ')].filter(Boolean).join(' · ')}
                    </p>
                    {inst.rorId && <p className="text-[11px] font-mono text-slate-500">{inst.rorId}</p>}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {mode === 'knowledge' && (concepts || chemicals || proteins) && (
        <div className="space-y-5">
          {/* Interactive Topic Hierarchy SVG */}
          {primaryConcept && (primaryConcept.siblings?.length ?? 0) > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Knowledge graph neighborhood: {primaryConcept.name}
                </h2>
                <span className="text-xs text-slate-500">
                  {[primaryConcept.domain, primaryConcept.field, primaryConcept.subfield].filter(Boolean).join(' / ')}
                </span>
              </div>
              <svg viewBox="0 0 640 200" className="w-full h-[180px]" role="img" aria-label="Scientific topic neighborhood graph">
                {(primaryConcept.siblings ?? []).map((sib, i, arr) => {
                  const angle = (i / Math.max(arr.length, 1)) * Math.PI * 2 - Math.PI / 2;
                  const rx = 320 + Math.cos(angle) * 200;
                  const ry = 100 + Math.sin(angle) * 68;
                  return (
                    <g
                      key={sib.id}
                      className="cursor-pointer"
                      onClick={() => onSearchLiterature(sib.name)}
                    >
                      <line x1={320} y1={100} x2={rx} y2={ry} className="stroke-slate-300 dark:stroke-slate-700" strokeWidth={1.25} />
                      <circle cx={rx} cy={ry} r={7} className="fill-blue-600 hover:fill-blue-800" />
                      <text
                        x={rx}
                        y={ry + (Math.sin(angle) >= 0 ? 18 : -12)}
                        textAnchor="middle"
                        className="fill-slate-700 dark:fill-slate-300 text-[10px]"
                      >
                        {sib.name.length > 26 ? `${sib.name.slice(0, 24)}…` : sib.name}
                      </text>
                    </g>
                  );
                })}
                <circle cx={320} cy={100} r={18} className="fill-slate-900 dark:fill-blue-500" />
                <text x={320} y={104} textAnchor="middle" className="fill-white text-[9.5px] font-semibold">
                  Topic
                </text>
              </svg>
              <p className="text-xs text-slate-500">Click any connected node to search literature for that topic.</p>
            </section>
          )}

          {/* OpenAlex Topics */}
          {(concepts ?? []).length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
              <div className="px-4 py-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                OpenAlex Research Topics ({concepts?.length})
              </div>
              {concepts?.map((c) => (
                <div key={c.id} className="p-4 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-serif text-base font-semibold text-slate-900 dark:text-slate-100">{c.name}</h3>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {formatNumber(c.worksCount)} works
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {[c.domain, c.field, c.subfield].filter(Boolean).join(' · ')}
                  </p>
                  {c.description && <p className="text-xs text-slate-600 dark:text-slate-400">{c.description}</p>}
                  <button
                    type="button"
                    onClick={() => onSearchLiterature(c.name)}
                    className="pt-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    Explore papers on this topic
                  </button>
                </div>
              ))}
            </section>
          )}

          {/* PubChem Chemicals */}
          {(chemicals ?? []).length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
              <div className="px-4 py-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                PubChem Chemical Compounds ({chemicals?.length})
              </div>
              {chemicals?.map((ch) => (
                <div key={ch.cid} className="p-4 space-y-1 text-xs">
                  <a href={ch.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400">
                    CID {ch.cid} — {ch.name}
                  </a>
                  <p className="font-mono text-slate-700 dark:text-slate-300">
                    Formula: {ch.formula} · MW: {ch.molecularWeight} g/mol
                  </p>
                  {ch.iupacName && <p className="text-slate-600 dark:text-slate-400">IUPAC: {ch.iupacName}</p>}
                  {ch.inChiKey && <p className="font-mono text-slate-500">InChIKey: {ch.inChiKey}</p>}
                </div>
              ))}
            </section>
          )}

          {/* UniProt Proteins */}
          {(proteins ?? []).length > 0 && (
            <section className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
              <div className="px-4 py-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                UniProtKB Protein Records ({proteins?.length})
              </div>
              {proteins?.map((p) => (
                <div key={p.accession} className="p-4 space-y-1 text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400">
                      {p.accession} — {p.name}
                    </a>
                    <span className="font-mono text-slate-500">
                      {p.reviewed ? 'Swiss-Prot (reviewed)' : 'TrEMBL'} · {p.length ?? '—'} aa
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    {p.organism}{p.geneNames.length > 0 ? ` · Genes: ${p.geneNames.join(', ')}` : ''}
                  </p>
                  {p.functionText && <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{p.functionText}</p>}
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
