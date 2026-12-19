import { useMemo, useState } from 'react';
import { Download, RotateCcw, Search, Trash2 } from 'lucide-react';
import { LibraryEntry, Publication, ReadingStatus } from '../types/research';
import { exportPublicationsToCsv } from '../lib/citations';
import { downloadTextFile } from '../lib/storage';
import { formatReadingStatus } from './formatters';
import { PublicationRow } from './PublicationRow';

interface LibraryViewProps {
  library: LibraryEntry[];
  onInspect: (pub: Publication) => void;
  onToggleSave: (pub: Publication) => void;
  onToggleFavorite: (pubId: string) => void;
  onAddToProject: (pub: Publication) => void;
  onRestoreEntry: (pubId: string) => void;
  onPermanentDelete: (pubId: string) => void;
  onNavigateSearch: () => void;
}

export function LibraryView({
  library,
  onInspect,
  onToggleSave,
  onToggleFavorite,
  onAddToProject,
  onRestoreEntry,
  onPermanentDelete,
  onNavigateSearch,
}: LibraryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'favorites' | 'important' | ReadingStatus | 'trash'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');

  const activeEntries = useMemo(() => library.filter((e) => !e.deletedAt), [library]);
  const trashedEntries = useMemo(() => library.filter((e) => Boolean(e.deletedAt)), [library]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of activeEntries) {
      for (const tag of entry.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeEntries]);

  const filtered = useMemo(() => {
    const source = statusFilter === 'trash' ? trashedEntries : activeEntries;
    return source
      .filter((entry) => {
        if (statusFilter === 'favorites' && !entry.isFavorite) return false;
        if (statusFilter === 'important' && !entry.isImportant) return false;
        if (
          statusFilter !== 'all' &&
          statusFilter !== 'favorites' &&
          statusFilter !== 'important' &&
          statusFilter !== 'trash' &&
          entry.readingStatus !== statusFilter
        ) {
          return false;
        }
        if (tagFilter !== 'all' && !entry.tags.includes(tagFilter)) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            entry.publication.title.toLowerCase().includes(q) ||
            entry.notes.toLowerCase().includes(q) ||
            entry.tags.some((t) => t.toLowerCase().includes(q)) ||
            entry.publication.authors.some((a) => a.name.toLowerCase().includes(q)) ||
            (entry.publication.identifiers.doi ?? '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [activeEntries, trashedEntries, statusFilter, tagFilter, search]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search personal library"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles, authors, notes, tags, or DOIs…"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            disabled={activeEntries.length === 0}
            onClick={() =>
              downloadTextFile(
                `meridian-library-${Date.now()}.csv`,
                exportPublicationsToCsv(activeEntries.map((e) => e.publication)),
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export library CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['all', `All (${activeEntries.length})`],
              ['favorites', `Favorites (${activeEntries.filter((e) => e.isFavorite).length})`],
              ['important', `Important (${activeEntries.filter((e) => e.isImportant).length})`],
              ['unread', 'Unread'],
              ['reading', 'Reading'],
              ['read', 'Read'],
              ['archived', 'Archived'],
              ['trash', `Trash (${trashedEntries.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`rounded-md px-2.5 py-1.5 font-medium whitespace-nowrap transition-colors ${
                statusFilter === id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {allTags.length > 0 && statusFilter !== 'trash' && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Tags:</span>
            <button
              type="button"
              onClick={() => setTagFilter('all')}
              className={tagFilter === 'all' ? 'font-semibold text-blue-700 dark:text-blue-400' : 'text-slate-600 hover:underline dark:text-slate-400'}
            >
              All
            </button>
            {allTags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tagFilter === tag ? 'all' : tag)}
                className={
                  tagFilter === tag
                    ? 'font-semibold text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 hover:underline dark:text-slate-400'
                }
              >
                #{tag} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {activeEntries.length === 0 && statusFilter !== 'trash'
                ? 'Your personal library is empty.'
                : 'No publications match these filters.'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeEntries.length === 0 && statusFilter !== 'trash'
                ? 'Save papers from federated search to keep notes, tags, reading statuses, and enrichment locally.'
                : 'Try switching reading status or clearing the search box.'}
            </p>
            {activeEntries.length === 0 && statusFilter !== 'trash' && (
              <button
                type="button"
                onClick={onNavigateSearch}
                className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                Start searching literature
              </button>
            )}
          </div>
        ) : statusFilter === 'trash' ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((entry) => (
              <div key={entry.publicationId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-serif text-base font-semibold text-slate-900 dark:text-slate-100">
                    {entry.publication.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Deleted {entry.deletedAt?.slice(0, 10)} · {formatReadingStatus(entry.readingStatus)}
                    {entry.notes ? ' · Contains personal notes' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestoreEntry(entry.publicationId)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => onPermanentDelete(entry.publicationId)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete forever
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          filtered.map((entry) => (
            <div key={entry.publicationId}>
              <PublicationRow
                publication={entry.publication}
                libraryEntry={entry}
                onInspect={onInspect}
                onToggleSave={onToggleSave}
                onToggleFavorite={onToggleFavorite}
                onAddToProject={onAddToProject}
              />
              {(entry.tags.length > 0 || entry.notes) && (
                <div className="border-b border-slate-200 bg-slate-50/50 px-5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {entry.tags.length > 0 && (
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {entry.tags.map((t) => `#${t}`).join(' ')}
                    </span>
                  )}
                  {entry.notes && (
                    <span className="truncate max-w-[65ch] italic">Note: {entry.notes}</span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
