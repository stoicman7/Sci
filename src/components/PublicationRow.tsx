import { AlertTriangle, Bookmark, BookmarkCheck, ExternalLink, FolderPlus, Star } from 'lucide-react';
import { LibraryEntry, Publication } from '../types/research';
import { formatDocType, formatNumber, formatReadingStatus, providerLabel } from './formatters';

interface PublicationRowProps {
  publication: Publication;
  libraryEntry?: LibraryEntry;
  onInspect: (pub: Publication) => void;
  onToggleSave: (pub: Publication) => void;
  onToggleFavorite?: (pubId: string) => void;
  onAddToProject?: (pub: Publication) => void;
  highlightLabel?: string;
}

export function PublicationRow({
  publication,
  libraryEntry,
  onInspect,
  onToggleSave,
  onToggleFavorite,
  onAddToProject,
  highlightLabel,
}: PublicationRowProps) {
  const isSaved = Boolean(libraryEntry && !libraryEntry.deletedAt);
  const authorSummary =
    publication.authors.length === 0
      ? 'Unknown authors'
      : publication.authors.length <= 3
        ? publication.authors.map((a) => a.name).join(', ')
        : `${publication.authors.slice(0, 3).map((a) => a.name).join(', ')} et al.`;

  const hasRetraction = publication.integrityFlags.some((f) => f.type === 'retracted' || f.type === 'withdrawn');
  const hasConcernOrCorrection = publication.integrityFlags.some(
    (f) => f.type === 'expression-of-concern' || f.type === 'correction' || f.type === 'erratum'
  );
  const hasConflict = publication.conflicts.length > 0;

  return (
    <article className="group border-b border-slate-200/90 py-5 transition-colors hover:bg-slate-50/70 dark:border-slate-800/90 dark:hover:bg-slate-900/40 px-4 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Quiet unboxed kicker line (zero-pill discipline) */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {publication.year ?? 'n.d.'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatDocType(publication.documentType)}</span>
            {publication.journal && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[300px] italic">{publication.journal}</span>
              </>
            )}
            {publication.isOpenAccess === true && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">Open access</span>
              </>
            )}
            {highlightLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-blue-700 dark:text-blue-400">{highlightLabel}</span>
              </>
            )}
            {isSaved && libraryEntry && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {formatReadingStatus(libraryEntry.readingStatus)}
                </span>
              </>
            )}
          </div>

          {/* Primary scholarly title */}
          <h3 className="text-[17px] leading-snug font-semibold text-slate-900 dark:text-slate-100">
            <button
              type="button"
              onClick={() => onInspect(publication)}
              className="text-left font-serif hover:text-blue-700 dark:hover:text-blue-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm"
            >
              {publication.title}
            </button>
          </h3>

          {/* Authors */}
          <p className="text-sm text-slate-600 dark:text-slate-400">{authorSummary}</p>

          {/* Abstract snippet */}
          {publication.abstract && (
            <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2 max-w-[76ch]">
              {publication.abstract}
            </p>
          )}

          {/* Integrity & conflict notices (text-first, non-hue-only) */}
          {(hasRetraction || hasConcernOrCorrection || hasConflict) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs">
              {hasRetraction && (
                <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Retracted / withdrawn notice detected
                </span>
              )}
              {!hasRetraction && hasConcernOrCorrection && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Correction or concern notice
                </span>
              )}
              {hasConflict && (
                <span className="text-amber-700 dark:text-amber-400 font-medium">
                  Provider metadata variance ({publication.conflicts.map((c) => c.field).join(', ')})
                </span>
              )}
            </div>
          )}

          {/* Provenance, identifiers & citations row */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {publication.citationCount !== null ? `${formatNumber(publication.citationCount)} citations` : 'Citations unavailable'}
            </span>
            {publication.identifiers.doi && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono truncate max-w-[240px]">DOI {publication.identifiers.doi}</span>
              </>
            )}
            {publication.identifiers.pmid && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">PMID {publication.identifiers.pmid}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Sources: {publication.sources.map(providerLabel).join(', ')}
            </span>
          </div>
        </div>

        {/* Right action column */}
        <div className="flex sm:flex-col items-center sm:items-end gap-1.5 shrink-0 pt-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleSave(publication)}
              aria-label={isSaved ? `Remove "${publication.title}" from library` : `Save "${publication.title}" to library`}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isSaved
                  ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {isSaved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
              {isSaved ? 'Saved' : 'Save'}
            </button>

            {isSaved && onToggleFavorite && libraryEntry && (
              <button
                type="button"
                onClick={() => onToggleFavorite(libraryEntry.publicationId)}
                aria-label={libraryEntry.isFavorite ? `Unfavorite "${publication.title}"` : `Favorite "${publication.title}"`}
                className={`rounded-md border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  libraryEntry.isFavorite
                    ? 'border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-400'
                    : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${libraryEntry.isFavorite ? 'fill-current' : ''}`} />
              </button>
            )}

            {onAddToProject && (
              <button
                type="button"
                onClick={() => onAddToProject(publication)}
                aria-label={`Add "${publication.title}" to project or review`}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 pt-0.5 text-xs">
            <button
              type="button"
              onClick={() => onInspect(publication)}
              className="font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              Investigate
            </button>
            {(publication.pdfUrl || publication.url) && (
              <a
                href={publication.pdfUrl || publication.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap"
              >
                {publication.pdfUrl ? 'PDF' : 'Source'}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
