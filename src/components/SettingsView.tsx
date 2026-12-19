import { useRef, useState } from 'react';
import { Download, Moon, Sun, Trash2, Upload } from 'lucide-react';
import { BackupPayload, UserPreferences } from '../types/research';
import { clearServerCache } from '../lib/apiClient';
import { validateBackupPayload } from '../lib/storage';
import { CitationFormat } from '../lib/citations';

interface SettingsViewProps {
  preferences: UserPreferences;
  stats: { libraryCount: number; projectCount: number; trackedCount: number };
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onExportBackup: () => void;
  onImportBackup: (payload: BackupPayload) => void;
}

export function SettingsView({
  preferences,
  stats,
  onUpdatePreferences,
  onExportBackup,
  onImportBackup,
}: SettingsViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setMessage(null);
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const checked = validateBackupPayload(parsed);
      if (!checked.ok) {
        setError(checked.error);
        return;
      }
      onImportBackup(checked.payload);
      setMessage(
        `Restored ${checked.payload.library.length} library items, ${checked.payload.projects.length} projects, and ${checked.payload.trackedSearches.length} tracked searches.`
      );
    } catch {
      setError('Could not parse backup file as valid JSON.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleClearCache = async () => {
    setMessage(null);
    try {
      await clearServerCache();
      setMessage('Server API cache cleared.');
    } catch {
      setError('Failed to clear server cache.');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {message && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Appearance & Defaults */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Workspace preferences</h2>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 text-xs">
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">Theme</p>
            <p className="text-slate-500">Switch between crisp light and low-glare dark modes.</p>
          </div>
          <button
            type="button"
            onClick={() => onUpdatePreferences({ theme: preferences.theme === 'dark' ? 'light' : 'dark' })}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {preferences.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {preferences.theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 text-xs">
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">Default citation style</p>
            <p className="text-slate-500">Used when opening the publication investigation drawer.</p>
          </div>
          <select
            aria-label="Default citation style"
            value={preferences.citationFormat}
            onChange={(e) => onUpdatePreferences({ citationFormat: e.target.value as CitationFormat })}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="apa">APA 7</option>
            <option value="mla">MLA 9</option>
            <option value="chicago">Chicago</option>
            <option value="vancouver">Vancouver</option>
            <option value="ieee">IEEE</option>
            <option value="bibtex">BibTeX</option>
            <option value="ris">RIS</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 text-xs">
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">Auto-enrich on inspect</p>
            <p className="text-slate-500">Automatically fetch NIH iCite, Unpaywall, OpenCitations, and related works when opening a paper.</p>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.autoEnrichOnInspect}
              onChange={(e) => onUpdatePreferences({ autoEnrichOnInspect: e.target.checked })}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>{preferences.autoEnrichOnInspect ? 'On' : 'Off'}</span>
          </label>
        </div>
      </section>

      {/* Local-First Data Backup */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Local-first backup & restore</h2>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Stored in browser IndexedDB: {stats.libraryCount} saved papers · {stats.projectCount} projects · {stats.trackedCount} tracked searches
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON backup
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Import backup
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={handleFileImport} className="sr-only" />

          <button
            type="button"
            onClick={handleClearCache}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear API cache
          </button>
        </div>
      </section>
    </div>
  );
}
