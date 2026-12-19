import { useState } from 'react';
import { Bell, CheckCheck, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Publication, TrackedSearch } from '../types/research';
import { runFederatedSearch } from '../lib/apiClient';
import { detectNewPublications } from '../lib/monitoring';
import { providerLabel } from './formatters';

interface MonitoringViewProps {
  trackedSearches: TrackedSearch[];
  onUpdateTracked: (updated: TrackedSearch) => void;
  onDeleteTracked: (id: string) => void;
  onInspect: (pub: Publication) => void;
  onNavigateSearch: () => void;
}

export function MonitoringView({
  trackedSearches,
  onUpdateTracked,
  onDeleteTracked,
  onInspect,
  onNavigateSearch,
}: MonitoringViewProps) {
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(trackedSearches[0]?.id ?? null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRunCheck = async (tracked: TrackedSearch) => {
    setCheckingId(tracked.id);
    setErrorMsg(null);
    try {
      const res = await runFederatedSearch({ ...tracked.searchQuery, page: 1 });
      const diff = detectNewPublications(tracked, res.results);
      const checkedAt = new Date().toISOString();
      const record = {
        checkedAt,
        totalFound: res.totalMerged,
        newCount: diff.newPublications.length,
        newPublicationIds: diff.newPublications.map((p) => p.id),
        providerErrors: res.providerStatuses
          .filter((s) => s.status === 'error')
          .map((s) => `${providerLabel(s.provider)}: ${s.error}`),
      };
      onUpdateTracked({
        ...tracked,
        lastCheckedAt: checkedAt,
        seenIds: diff.updatedSeenIds,
        seenTitleKeys: diff.updatedSeenTitleKeys,
        unreadNewIds: Array.from(new Set([...tracked.unreadNewIds, ...diff.newPublications.map((p) => p.id)])),
        recentNewPublications: [...diff.newPublications, ...tracked.recentNewPublications].slice(0, 40),
        history: [record, ...tracked.history].slice(0, 20),
      });
      setExpandedId(tracked.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Check failed.');
    } finally {
      setCheckingId(null);
    }
  };

  const handleMarkSeen = (tracked: TrackedSearch) => {
    onUpdateTracked({ ...tracked, unreadNewIds: [] });
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {trackedSearches.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <Bell className="mx-auto h-6 w-6 text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No tracked searches yet
          </h2>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Save any query from Search to monitor newly published research. Re-running a tracked search compares persistent IDs (DOI, PMID, arXiv ID) and normalized titles so already-seen records are never flagged twice.
          </p>
          <button
            type="button"
            onClick={onNavigateSearch}
            className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            Go to Search
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {trackedSearches.map((t) => {
            const isExpanded = expandedId === t.id;
            const isChecking = checkingId === t.id;
            return (
              <div
                key={t.id}
                className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                        {t.label}
                      </span>
                      {t.unreadNewIds.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-700 dark:text-blue-400 font-mono tabular-nums">
                            {t.unreadNewIds.length} new
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Field: {t.searchQuery.field} · {t.searchQuery.providers.length} providers · {t.seenIds.length} seen keys ·{' '}
                      {t.lastCheckedAt ? `Checked ${t.lastCheckedAt.slice(0, 16).replace('T', ' ')}` : 'Not re-checked yet'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isChecking}
                      onClick={() => handleRunCheck(t)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      {isChecking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      {isChecking ? 'Checking…' : 'Check for new'}
                    </button>
                    {t.unreadNewIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleMarkSeen(t)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark seen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : t.id)}
                      className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                    >
                      {isExpanded ? 'Hide' : 'Details'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTracked(t.id)}
                      aria-label={`Delete tracked search ${t.label}`}
                      className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/50 p-4 sm:p-5 space-y-5 dark:border-slate-800 dark:bg-slate-950/40">
                    {/* Newly discovered papers */}
                    <section className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Newly discovered publications ({t.recentNewPublications.length})
                      </h3>
                      {t.recentNewPublications.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No new publications detected since baseline snapshot.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                          {t.recentNewPublications.slice(0, 12).map((pub) => (
                            <div key={pub.id} className="flex items-start justify-between gap-3 p-3 text-xs">
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onInspect(pub)}
                                  className="text-left font-serif text-sm font-semibold text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-400"
                                >
                                  {pub.title}
                                </button>
                                <p className="mt-0.5 text-slate-500 font-mono tabular-nums">
                                  {pub.year ?? 'n.d.'} · {pub.journal ?? 'Unknown venue'}
                                  {t.unreadNewIds.includes(pub.id) ? ' · Unread new' : ''}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Check history */}
                    <section className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Historical checking log
                      </h3>
                      {t.history.length === 0 ? (
                        <p className="text-xs text-slate-500">No re-checks recorded yet.</p>
                      ) : (
                        <div className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                              <tr>
                                <th className="px-3 py-2 text-left font-medium">Checked</th>
                                <th className="px-3 py-2 text-right font-medium">Retrieved</th>
                                <th className="px-3 py-2 text-right font-medium">New</th>
                                <th className="px-3 py-2 text-left font-medium">Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                              {t.history.map((h, i) => (
                                <tr key={i}>
                                  <td className="px-3 py-2">{h.checkedAt.slice(0, 16).replace('T', ' ')}</td>
                                  <td className="px-3 py-2 text-right">{h.totalFound}</td>
                                  <td className="px-3 py-2 text-right font-semibold text-blue-700 dark:text-blue-400">{h.newCount}</td>
                                  <td className="px-3 py-2 font-sans text-slate-500">
                                    {h.providerErrors.length > 0 ? `${h.providerErrors.length} provider error(s)` : 'OK'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
