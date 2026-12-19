import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import {
  LibraryEntry,
  Publication,
  ReadingStatus,
  ResearchProject,
} from '../types/research';
import { CitationFormat, formatCitation } from '../lib/citations';
import { enrichPublication } from '../lib/apiClient';
import { formatDocType, formatNumber, providerLabel } from './formatters';
import { CitationNetworkSvg } from './CitationNetworkSvg';

interface PublicationDrawerProps {
  publication: Publication | null;
  libraryEntry?: LibraryEntry;
  projects: ResearchProject[];
  defaultCitationFormat: CitationFormat;
  autoEnrich: boolean;
  onClose: () => void;
  onEnriched: (updated: Publication) => void;
  onToggleSave: (pub: Publication) => void;
  onUpdateLibraryMeta: (
    publicationId: string,
    patch: Partial<Pick<LibraryEntry, 'isFavorite' | 'isImportant' | 'readingStatus' | 'notes' | 'tags'>>
  ) => void;
  onAddToProject: (projectId: string, pub: Publication) => void;
  onLookupDoi: (doi: string) => void;
}

const CITATION_FORMATS: Array<{ id: CitationFormat; label: string }> = [
  { id: 'apa', label: 'APA 7' },
  { id: 'mla', label: 'MLA 9' },
  { id: 'chicago', label: 'Chicago' },
  { id: 'vancouver', label: 'Vancouver' },
  { id: 'ieee', label: 'IEEE' },
  { id: 'bibtex', label: 'BibTeX' },
  { id: 'ris', label: 'RIS' },
];

type DrawerTab = 'overview' | 'citations' | 'cite' | 'provenance';

export function PublicationDrawer({
  publication,
  libraryEntry,
  projects,
  defaultCitationFormat,
  autoEnrich,
  onClose,
  onEnriched,
  onToggleSave,
  onUpdateLibraryMeta,
  onAddToProject,
  onLookupDoi,
}: PublicationDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [citationFmt, setCitationFmt] = useState<CitationFormat>(defaultCitationFormat);
  const [enriching, setEnriching] = useState(false);
  const [enrichMessage, setEnrichMessage] = useState<string | null>(null);
  const [enrichStatuses, setEnrichStatuses] = useState<
    Array<{ provider: string; status: string; durationMs: number; note?: string; error?: string }>
  >([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  useEffect(() => {
    if (!publication) return;
    setActiveTab('overview');
    setEnrichMessage(null);
    setEnrichStatuses([]);
    setNoteDraft(libraryEntry?.notes ?? '');
    setSelectedProjectId(projects[0]?.id ?? '');
  }, [publication?.id]);

  useEffect(() => {
    setNoteDraft(libraryEntry?.notes ?? '');
  }, [libraryEntry?.publicationId, libraryEntry?.notes]);

  useEffect(() => {
    if (!publication) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [publication, onClose]);

  useEffect(() => {
    if (publication && autoEnrich && !publication.enriched && !enriching) {
      void handleEnrich();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publication?.id]);

  if (!publication) return null;

  const isSaved = Boolean(libraryEntry && !libraryEntry.deletedAt);
  const currentCitationText = formatCitation(publication, citationFmt);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Fallback ignored cleanly
    }
  };

  const handleEnrich = async () => {
    setEnriching(true);
    setEnrichMessage(null);
    try {
      const res = await enrichPublication(publication);
      setEnrichStatuses(res.providerStatuses);
      onEnriched(res.publication);
      const okCount = res.providerStatuses.filter((s) => s.status === 'ok').length;
      setEnrichMessage(`Enriched from ${okCount} scientific ${okCount === 1 ? 'source' : 'sources'}.`);
    } catch (err) {
      setEnrichMessage(err instanceof Error ? err.message : 'Enrichment request failed.');
    } finally {
      setEnriching(false);
    }
  };

  const handleAddTag = () => {
    const cleaned = newTag.trim();
    if (!cleaned || !isSaved || !libraryEntry) return;
    const nextTags = Array.from(new Set([...libraryEntry.tags, cleaned]));
    onUpdateLibraryMeta(libraryEntry.publicationId, { tags: nextTags });
    setNewTag('');
  };

  const handleRemoveTag = (tag: string) => {
    if (!isSaved || !libraryEntry) return;
    onUpdateLibraryMeta(libraryEntry.publicationId, {
      tags: libraryEntry.tags.filter((t) => t !== tag),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Publication investigation">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />

      {/* Slide-over panel */}
      <div className="relative z-10 flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">{publication.year ?? 'n.d.'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDocType(publication.documentType)}</span>
              {publication.journal && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="italic truncate max-w-[280px]">{publication.journal}</span>
                </>
              )}
              {publication.isOpenAccess === true && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    Open access{publication.openAccessStatus !== 'unknown' ? ` (${publication.openAccessStatus})` : ''}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-1.5 font-serif text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100">
              {publication.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close publication drawer"
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-3 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(publication)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isSaved
                  ? 'bg-blue-700 text-white hover:bg-blue-800'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
              {isSaved ? 'Saved in library' : 'Save to library'}
            </button>

            <button
              type="button"
              onClick={handleEnrich}
              disabled={enriching}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {enriching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {enriching ? 'Enriching…' : publication.enriched ? 'Refresh enrichment' : 'Enrich metadata'}
            </button>

            {isSaved && libraryEntry && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLibraryMeta(libraryEntry.publicationId, { isFavorite: !libraryEntry.isFavorite })
                  }
                  aria-label="Toggle favorite"
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    libraryEntry.isFavorite
                      ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-400'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${libraryEntry.isFavorite ? 'fill-current' : ''}`} />
                  Favorite
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLibraryMeta(libraryEntry.publicationId, { isImportant: !libraryEntry.isImportant })
                  }
                  aria-label="Toggle important marker"
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    libraryEntry.isImportant
                      ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-400'
                      : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  Important
                </button>
              </>
            )}
          </div>

          {projects.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Select project to add paper"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 max-w-[170px]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => selectedProjectId && onAddToProject(selectedProjectId, publication)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          )}
        </div>

        {/* Navigation tabs */}
        <div className="flex items-center gap-6 border-b border-slate-200 px-6 text-sm dark:border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview & Notes' },
              {
                id: 'citations',
                label: `Citations & Graph (${formatNumber(publication.citationCount)})`,
              },
              { id: 'cite', label: 'Cite & Export' },
              {
                id: 'provenance',
                label: `Provenance${publication.conflicts.length > 0 ? ` (${publication.conflicts.length} conflicts)` : ''}`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 py-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === tab.id
                  ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {enrichMessage && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {enrichMessage}
            </div>
          )}

          {/* Integrity warnings */}
          {publication.integrityFlags.length > 0 && (
            <div className="rounded-md border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Research integrity notices detected
              </p>
              {publication.integrityFlags.map((flag, idx) => (
                <p key={idx}>
                  <span className="font-medium">{flag.label}</span> · Source: {providerLabel(flag.source)}
                  {flag.detail ? ` — ${flag.detail}` : ''}
                </p>
              ))}
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              {/* Key metrics strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Citations (max)</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatNumber(publication.citationCount)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">References</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatNumber(publication.referenceCount)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">NIH iCite RCR</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {publication.icite?.rcr !== undefined && publication.icite?.rcr !== null
                      ? publication.icite.rcr.toFixed(2)
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Sources merged</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {publication.sources.length}
                  </p>
                </div>
              </div>

              {/* Semantic Scholar TL;DR */}
              {publication.tldr && (
                <section className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Summary (Semantic Scholar TL;DR)
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 rounded-md p-3.5 border border-slate-200 dark:border-slate-800">
                    {publication.tldr}
                  </p>
                </section>
              )}

              {/* Abstract */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Abstract</h3>
                {publication.abstract ? (
                  <p className="font-serif text-[15.5px] leading-[1.7] text-slate-800 dark:text-slate-200 max-w-[70ch]">
                    {publication.abstract}
                  </p>
                ) : (
                  <p className="text-sm italic text-slate-500 dark:text-slate-400">
                    No abstract available from retrieved providers. Try refreshing enrichment to check Europe PMC, OpenAlex, and Semantic Scholar.
                  </p>
                )}
              </section>

              {/* Authors & affiliations */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Authors & affiliations ({publication.authors.length})
                </h3>
                {publication.authors.length === 0 ? (
                  <p className="text-sm text-slate-500">Not listed in provider metadata.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-b border-slate-200 dark:border-slate-800">
                    {publication.authors.slice(0, 12).map((author, idx) => (
                      <div key={idx} className="py-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {author.name}
                          {author.orcid && (
                            <a
                              href={`https://orcid.org/${author.orcid}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-2 font-mono text-[11px] font-normal text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              ORCID {author.orcid}
                            </a>
                          )}
                        </span>
                        {author.affiliations && author.affiliations.length > 0 && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[340px]">
                            {author.affiliations[0]}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Identifiers & copy */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Persistent identifiers</h3>
                <div className="grid sm:grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      ['DOI', publication.identifiers.doi],
                      ['PMID', publication.identifiers.pmid],
                      ['PMCID', publication.identifiers.pmcid],
                      ['arXiv', publication.identifiers.arxivId],
                      ['OpenAlex', publication.identifiers.openAlexId],
                      ['HAL', publication.identifiers.halId],
                    ] as const
                  )
                    .filter(([, val]) => Boolean(val))
                    .map(([label, val]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <span className="text-slate-500 dark:text-slate-400 mr-2">{label}</span>
                          <span className="font-mono text-slate-900 dark:text-slate-100 break-all">{val}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(label, String(val))}
                          aria-label={`Copy ${label}`}
                          className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                        >
                          {copiedKey === label ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    ))}
                </div>
              </section>

              {/* Full-text locations */}
              {publication.fullTextLocations.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Full-text & repository links</h3>
                  <div className="divide-y divide-slate-100 border-t border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {publication.fullTextLocations.map((loc, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {providerLabel(loc.source)} · {loc.hostType ?? 'Link'}
                            {loc.isOpenAccess ? ' · Open access' : ''}
                          </p>
                          {loc.license && <p className="text-slate-500 font-mono truncate">{loc.license}</p>}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {loc.pdfUrl && (
                            <a
                              href={loc.pdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                            >
                              PDF <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <a
                            href={loc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                          >
                            Page <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Topics */}
              {(publication.topics.length > 0 || publication.keywords.length > 0) && (
                <section className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Topics & keywords</h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {Array.from(
                      new Set([...publication.topics.map((t) => t.name), ...publication.keywords])
                    )
                      .slice(0, 14)
                      .join(' · ')}
                  </p>
                </section>
              )}

              {/* Personal Library Notes & Tags */}
              <section className="border-t border-slate-200 pt-5 space-y-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Personal research annotations
                  </h3>
                  {!isSaved && (
                    <button
                      type="button"
                      onClick={() => onToggleSave(publication)}
                      className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Save to enable notes & tags
                    </button>
                  )}
                </div>

                {isSaved && libraryEntry && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <label htmlFor="drawer-reading-status" className="text-xs text-slate-500 dark:text-slate-400">
                        Reading status
                      </label>
                      <select
                        id="drawer-reading-status"
                        value={libraryEntry.readingStatus}
                        onChange={(e) =>
                          onUpdateLibraryMeta(libraryEntry.publicationId, {
                            readingStatus: e.target.value as ReadingStatus,
                          })
                        }
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        <option value="unread">Unread</option>
                        <option value="skimmed">Skimmed</option>
                        <option value="reading">Reading</option>
                        <option value="read">Read</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="drawer-tags" className="text-xs text-slate-500 dark:text-slate-400">
                        Custom tags
                      </label>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {libraryEntry.tags.map((tag) => (
                          <span key={tag} className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                            #{tag}
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(tag)}
                              aria-label={`Remove tag ${tag}`}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          id="drawer-tags"
                          type="text"
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                          placeholder="Add tag (e.g. methodology, keystone)"
                          className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={handleAddTag}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Add tag
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="drawer-notes" className="text-xs text-slate-500 dark:text-slate-400">
                        Research notes (preserved independently of API enrichment)
                      </label>
                      <textarea
                        id="drawer-notes"
                        rows={4}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        onBlur={() =>
                          onUpdateLibraryMeta(libraryEntry.publicationId, { notes: noteDraft })
                        }
                        placeholder="Record key findings, methods, limitations, or quotes…"
                        className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === 'citations' && (
            <div className="space-y-6">
              {/* Per-provider citation comparison */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Citation counts by provider
                </h3>
                {publication.citationCounts.length === 0 ? (
                  <p className="text-sm text-slate-500">No citation count metrics retrieved yet.</p>
                ) : (
                  <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Provider</th>
                          <th className="px-3 py-2 text-right font-medium">Count</th>
                          <th className="px-3 py-2 text-left font-medium">Retrieved</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {publication.citationCounts.map((c, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                              {providerLabel(c.provider)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {formatNumber(c.count)}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-500">
                              {c.retrievedAt.slice(0, 10)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* NIH iCite indicators */}
              {publication.icite && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    NIH iCite impact indicators
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t border-b border-slate-200 py-3 dark:border-slate-800">
                    <div>
                      <span className="text-slate-500">RCR</span>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {publication.icite.rcr?.toFixed(2) ?? '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">NIH percentile</span>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {publication.icite.nihPercentile !== null && publication.icite.nihPercentile !== undefined
                          ? `${publication.icite.nihPercentile.toFixed(1)}%`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">APT (translation)</span>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {publication.icite.apt !== null && publication.icite.apt !== undefined
                          ? `${(publication.icite.apt * 100).toFixed(0)}%`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Citations / yr</span>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {publication.icite.citationsPerYear?.toFixed(1) ?? '—'}
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* Interactive SVG graph */}
              <CitationNetworkSvg
                publication={publication}
                onSelectDoi={(doi) => {
                  onLookupDoi(doi);
                  onClose();
                }}
              />

              {/* Lists of Citing, References, Related */}
              {publication.citingPapers && publication.citingPapers.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Top citing papers ({publication.citingPapers.length})
                  </h3>
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {publication.citingPapers.map((item, i) => (
                      <li key={i} className="py-2.5 text-xs space-y-0.5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{item.title || item.doi}</p>
                        <p className="text-slate-500 font-mono tabular-nums">
                          {item.year ?? 'n.d.'} · {formatNumber(item.citationCount)} citations
                          {item.doi && (
                            <>
                              {' · '}
                              <button
                                type="button"
                                onClick={() => {
                                  onLookupDoi(item.doi!);
                                  onClose();
                                }}
                                className="text-blue-700 hover:underline dark:text-blue-400"
                              >
                                Lookup DOI
                              </button>
                            </>
                          )}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {publication.references && publication.references.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    References ({publication.references.length})
                  </h3>
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {publication.references.slice(0, 15).map((item, i) => (
                      <li key={i} className="py-2 text-xs space-y-0.5">
                        <p className="text-slate-900 dark:text-slate-100">{item.title || item.doi}</p>
                        <p className="text-slate-500 font-mono">
                          {item.year ?? 'n.d.'}
                          {item.doi && ` · ${item.doi}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {activeTab === 'cite' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                {CITATION_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setCitationFmt(fmt.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      citationFmt === fmt.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>

              <pre className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                {currentCitationText}
              </pre>

              <button
                type="button"
                onClick={() => handleCopy('citation', currentCitationText)}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                {copiedKey === 'citation' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'citation' ? 'Copied citation' : 'Copy citation'}
              </button>
            </div>
          )}

          {activeTab === 'provenance' && (
            <div className="space-y-6">
              {publication.conflicts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-400">
                    Recorded metadata disagreements (preserved transparently)
                  </h3>
                  <div className="divide-y divide-amber-200 rounded-md border border-amber-200 bg-amber-50/50 dark:divide-amber-900 dark:border-amber-900 dark:bg-amber-950/30">
                    {publication.conflicts.map((conflict, idx) => (
                      <div key={idx} className="p-3 text-xs space-y-1">
                        <p className="font-semibold text-amber-900 dark:text-amber-300">
                          Field: {conflict.field}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-amber-800 dark:text-amber-200 font-mono">
                          {conflict.values.map((v, i) => (
                            <span key={i}>
                              {providerLabel(v.provider)}: {String(v.value)}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Source provenance log
                </h3>
                <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Provider</th>
                        <th className="px-3 py-2 text-left font-medium">Fields supplied</th>
                        <th className="px-3 py-2 text-left font-medium">Retrieved</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {publication.provenance.map((p, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {providerLabel(p.provider)}
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                            {p.fields.join(', ')}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-500">
                            {p.retrievedAt.slice(0, 10)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {enrichStatuses.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Latest enrichment run
                  </h3>
                  <div className="divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800 text-xs">
                    {enrichStatuses.map((s, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {providerLabel(s.provider)}
                        </span>
                        <span
                          className={
                            s.status === 'ok'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : s.status === 'skipped'
                                ? 'text-slate-500'
                                : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {s.status === 'ok' ? `OK (${s.durationMs}ms)` : s.error || s.note || s.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {publication.queryBridgeNote && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bridge note: {publication.queryBridgeNote}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
