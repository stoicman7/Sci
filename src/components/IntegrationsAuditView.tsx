import { useState } from 'react';
import { API_DIRECTORY, AUDIT_CYCLES } from '../lib/apiCatalog';
import { ServerCapabilities } from '../types/research';

interface IntegrationsAuditViewProps {
  capabilities: ServerCapabilities | null;
}

export function IntegrationsAuditView({ capabilities }: IntegrationsAuditViewProps) {
  const [subTab, setSubTab] = useState<'apis' | 'cycles'>('apis');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSubTab('apis')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              subTab === 'apis'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Scientific APIs ({API_DIRECTORY.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cycles')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              subTab === 'cycles'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            20-Cycle Audit Log
          </button>
        </div>

        {capabilities && (
          <p className="text-xs font-mono text-slate-500 tabular-nums">
            Cache entries: {capabilities.cacheStats.entries}/{capabilities.cacheStats.maxEntries} · Optional keys configured:{' '}
            {Object.values(capabilities.optionalKeys).filter(Boolean).length}/{Object.keys(capabilities.optionalKeys).length}
          </p>
        )}
      </div>

      {subTab === 'apis' ? (
        <div className="space-y-4">
          {capabilities && (
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <p className="text-slate-500">OPENALEX_API_KEY</p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capabilities.optionalKeys.openAlexApiKey ? 'Configured' : 'Shared IP budget'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">NCBI_API_KEY (PubMed)</p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capabilities.optionalKeys.ncbiApiKey ? 'Configured' : 'Public 3 req/s pool'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">SEMANTIC_SCHOLAR_API_KEY</p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capabilities.optionalKeys.semanticScholarApiKey ? 'Configured' : 'Shared public tier'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">CORE_API_KEY</p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capabilities.optionalKeys.coreApiKey ? 'Configured' : 'Not set (skipped)'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">GITHUB_TOKEN</p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {capabilities.optionalKeys.githubToken ? 'Configured' : 'Public 10 req/min'}
                </p>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Service</th>
                  <th className="px-4 py-2.5 text-left font-medium">Category</th>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-left font-medium">Auth & limits</th>
                  <th className="px-4 py-2.5 text-left font-medium">Capabilities & honest notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {API_DIRECTORY.map((api) => (
                  <tr key={api.id} className="align-top">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {api.name}
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{api.category}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={
                          api.status === 'integrated'
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : api.status === 'bridged'
                              ? 'font-medium text-amber-700 dark:text-amber-400'
                              : api.status === 'key-gated'
                                ? 'font-medium text-blue-700 dark:text-blue-400'
                                : 'font-medium text-slate-500'
                        }
                      >
                        {api.status === 'integrated'
                          ? 'Integrated'
                          : api.status === 'bridged'
                            ? 'Bridged'
                            : api.status === 'key-gated'
                              ? 'Key required'
                              : 'Unavailable'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <p>{api.authRequired}</p>
                      <p className="font-mono text-[11px] text-slate-500">{api.rateLimit}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-md space-y-1">
                      <p>{api.provides}</p>
                      {api.limitations && (
                        <p className="text-amber-700 dark:text-amber-400">Note: {api.limitations}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium w-16">Cycle</th>
                <th className="px-4 py-2.5 text-left font-medium">Focus area</th>
                <th className="px-4 py-2.5 text-left font-medium">Findings</th>
                <th className="px-4 py-2.5 text-left font-medium">Changes made</th>
                <th className="px-4 py-2.5 text-left font-medium">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {AUDIT_CYCLES.map((c) => (
                <tr key={c.cycle} className="align-top">
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {String(c.cycle).padStart(2, '0')}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 min-w-[180px]">
                    {c.focus}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400 min-w-[200px]">
                    {c.findings}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400 min-w-[220px]">
                    {c.changes}
                  </td>
                  <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 min-w-[180px]">
                    {c.verification}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
