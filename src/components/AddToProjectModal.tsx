import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Publication, ResearchProject } from '../types/research';

interface AddToProjectModalProps {
  publication: Publication | null;
  projects: ResearchProject[];
  onClose: () => void;
  onAdd: (projectId: string, pub: Publication) => void;
  onCreateAndAdd: (projectName: string, pub: Publication) => void;
}

export function AddToProjectModal({
  publication,
  projects,
  onClose,
  onAdd,
  onCreateAndAdd,
}: AddToProjectModalProps) {
  const [newName, setNewName] = useState('');

  if (!publication) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Add publication to project">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Add to project or review
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 truncate">{publication.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal" className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {projects.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800 max-h-56 overflow-y-auto">
              {projects.map((p) => {
                const exists = p.items.some((i) => i.publicationId === publication.id);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{p.name}</p>
                      <p className="text-slate-500">{p.items.length} papers</p>
                    </div>
                    <button
                      type="button"
                      disabled={exists}
                      onClick={() => {
                        onAdd(p.id, publication);
                        onClose();
                      }}
                      className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800"
                    >
                      {exists ? 'Added' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              onCreateAndAdd(newName.trim(), publication);
              setNewName('');
              onClose();
            }}
            className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800"
          >
            <label htmlFor="quick-project-name" className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
              Or create a new systematic review
            </label>
            <div className="flex gap-2">
              <input
                id="quick-project-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Project name…"
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Create
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
