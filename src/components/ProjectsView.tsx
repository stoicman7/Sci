import { useMemo, useState } from 'react';
import { Download, FolderPlus, Plus, Trash2 } from 'lucide-react';
import {
  LibraryEntry,
  ProjectPublicationLink,
  ProjectType,
  Publication,
  ResearchProject,
  ScreeningDecision,
  ScreeningStage,
} from '../types/research';
import { exportReviewScreeningToCsv } from '../lib/citations';
import { downloadTextFile } from '../lib/storage';
import { formatDecision } from './formatters';

interface ProjectsViewProps {
  projects: ResearchProject[];
  library: LibraryEntry[];
  onCreateProject: (data: {
    name: string;
    description: string;
    type: ProjectType;
    researchQuestion?: string;
    inclusionCriteria?: string;
    exclusionCriteria?: string;
  }) => void;
  onDeleteProject: (projectId: string) => void;
  onAddLibraryItemToProject: (projectId: string, pub: Publication) => void;
  onUpdateLink: (
    projectId: string,
    publicationId: string,
    patch: Partial<Pick<ProjectPublicationLink, 'decision' | 'stage' | 'exclusionReason' | 'screeningNotes' | 'rating' | 'labels'>>
  ) => void;
  onRemoveFromProject: (projectId: string, publicationId: string) => void;
  onInspect: (pub: Publication) => void;
}

export function ProjectsView({
  projects,
  library,
  onCreateProject,
  onDeleteProject,
  onAddLibraryItemToProject,
  onUpdateLink,
  onRemoveFromProject,
  onInspect,
}: ProjectsViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(projects[0]?.id ?? null);
  const [showCreate, setShowCreate] = useState(projects.length === 0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<ProjectType>('systematic-review');
  const [researchQuestion, setResearchQuestion] = useState('');
  const [inclusionCriteria, setInclusionCriteria] = useState('');
  const [exclusionCriteria, setExclusionCriteria] = useState('');

  const [decisionFilter, setDecisionFilter] = useState<'all' | ScreeningDecision>('all');
  const [searchWithin, setSearchWithin] = useState('');
  const [addLibOpen, setAddLibOpen] = useState(false);

  const activeProject = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const stats = useMemo(() => {
    if (!activeProject) return { total: 0, pending: 0, include: 0, exclude: 0, maybe: 0 };
    return activeProject.items.reduce(
      (acc, item) => {
        acc.total += 1;
        acc[item.decision] += 1;
        return acc;
      },
      { total: 0, pending: 0, include: 0, exclude: 0, maybe: 0 }
    );
  }, [activeProject]);

  const screenedPercent = stats.total > 0 ? Math.round(((stats.total - stats.pending) / stats.total) * 100) : 0;

  const visibleItems = useMemo(() => {
    if (!activeProject) return [];
    return activeProject.items.filter((item) => {
      if (decisionFilter !== 'all' && item.decision !== decisionFilter) return false;
      if (searchWithin.trim()) {
        const q = searchWithin.toLowerCase();
        return (
          item.publicationSnapshot.title.toLowerCase().includes(q) ||
          item.screeningNotes.toLowerCase().includes(q) ||
          (item.exclusionReason ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeProject, decisionFilter, searchWithin]);

  const activeLibrary = library.filter((e) => !e.deletedAt);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreateProject({
      name: name.trim(),
      description: description.trim(),
      type,
      researchQuestion: researchQuestion.trim() || undefined,
      inclusionCriteria: inclusionCriteria.trim() || undefined,
      exclusionCriteria: exclusionCriteria.trim() || undefined,
    });
    setName('');
    setDescription('');
    setResearchQuestion('');
    setInclusionCriteria('');
    setExclusionCriteria('');
    setShowCreate(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left sidebar list of projects */}
      <aside className="lg:col-span-4 xl:col-span-3 rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Projects & reviews ({projects.length})
          </h2>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {projects.length === 0 ? (
            <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
              No research projects yet. Create one to screen and classify publications independently of your main library.
            </p>
          ) : (
            projects.map((p) => {
              const isSelected = activeProject?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(p.id);
                    setShowCreate(false);
                  }}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-blue-50/80 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {p.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {p.type === 'systematic-review' ? 'Review' : p.type === 'reading-list' ? 'Reading list' : 'Project'} · {p.items.length} papers
                  </p>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main workspace */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-5">
        {showCreate && (
          <form
            onSubmit={handleCreate}
            className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create research project or systematic review
            </h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400 block">Name *</span>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Systematic Review: Urban Heat Mitigation"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400 block">Workflow type</span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as ProjectType)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="systematic-review">Systematic literature review</option>
                  <option value="project">Research project</option>
                  <option value="reading-list">Reading list</option>
                </select>
              </label>
            </div>
            <label className="space-y-1 block text-xs">
              <span className="text-slate-600 dark:text-slate-400 block">Description</span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope and objective of this collection"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            {type === 'systematic-review' && (
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-400 block">Research question</span>
                  <textarea
                    rows={2}
                    value={researchQuestion}
                    onChange={(e) => setResearchQuestion(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-400 block">Inclusion criteria</span>
                  <textarea
                    rows={2}
                    value={inclusionCriteria}
                    onChange={(e) => setInclusionCriteria(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-400 block">Exclusion criteria</span>
                  <textarea
                    rows={2}
                    value={exclusionCriteria}
                    onChange={(e) => setExclusionCriteria(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                Create workspace
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {activeProject && (
          <>
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-2xl">
                  <h2 className="font-serif text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {activeProject.name}
                  </h2>
                  {activeProject.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-400">{activeProject.description}</p>
                  )}
                  {activeProject.researchQuestion && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">Question:</span>{' '}
                      {activeProject.researchQuestion}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddLibOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    Add from library
                  </button>
                  <button
                    type="button"
                    disabled={activeProject.items.length === 0}
                    onClick={() =>
                      downloadTextFile(
                        `review-${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
                        exportReviewScreeningToCsv(activeProject.name, activeProject.items),
                        'text/csv;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export screening
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(activeProject.id)}
                    aria-label={`Delete project ${activeProject.name}`}
                    className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Screening progress bar */}
              <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Screening progress:{' '}
                    <span className="font-mono tabular-nums">{screenedPercent}%</span> ({stats.total - stats.pending}/{stats.total} reviewed)
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Included: {stats.include} · Excluded: {stats.exclude} · Maybe: {stats.maybe} · Pending: {stats.pending}
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {stats.total > 0 && (
                    <>
                      <div className="bg-emerald-600" style={{ width: `${(stats.include / stats.total) * 100}%` }} />
                      <div className="bg-amber-500" style={{ width: `${(stats.maybe / stats.total) * 100}%` }} />
                      <div className="bg-red-600" style={{ width: `${(stats.exclude / stats.total) * 100}%` }} />
                    </>
                  )}
                </div>
              </div>

              {/* Optional add-from-library selector */}
              {addLibOpen && (
                <div className="border-t border-slate-200 pt-4 space-y-2 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Select saved papers from your personal library to include in this project:
                  </p>
                  {activeLibrary.length === 0 ? (
                    <p className="text-xs text-slate-500">Your personal library has no saved papers yet.</p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {activeLibrary.map((entry) => {
                        const already = activeProject.items.some((i) => i.publicationId === entry.publicationId);
                        return (
                          <div key={entry.publicationId} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                            <span className="truncate text-slate-800 dark:text-slate-200">
                              {entry.publication.title}
                            </span>
                            <button
                              type="button"
                              disabled={already}
                              onClick={() => onAddLibraryItemToProject(activeProject.id, entry.publication)}
                              className="shrink-0 font-medium text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline dark:text-blue-400"
                            >
                              {already ? 'Added' : 'Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Filters */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {(['all', 'pending', 'include', 'maybe', 'exclude'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDecisionFilter(d)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        decisionFilter === d
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {d === 'all' ? 'All' : formatDecision(d)}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={searchWithin}
                  onChange={(e) => setSearchWithin(e.target.value)}
                  placeholder="Search within project…"
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                />
              </div>
            </div>

            {/* Screening Cards */}
            <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-slate-900 dark:divide-slate-800">
              {visibleItems.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No papers in this screening queue yet. Add papers from Search results or your personal library.
                </p>
              ) : (
                visibleItems.map((item) => {
                  const pub = item.publicationSnapshot;
                  return (
                    <div key={item.publicationId} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {pub.year ?? 'n.d.'} · {pub.journal ?? 'Unknown venue'} · Stage: {item.stage}
                          </div>
                          <button
                            type="button"
                            onClick={() => onInspect(pub)}
                            className="text-left font-serif text-base font-semibold text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-400"
                          >
                            {pub.title}
                          </button>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {pub.abstract || 'No abstract available.'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveFromProject(activeProject.id, item.publicationId)}
                          className="text-xs text-slate-400 hover:text-red-600 shrink-0"
                        >
                          Remove
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {(['include', 'maybe', 'exclude', 'pending'] as ScreeningDecision[]).map((dec) => (
                          <button
                            key={dec}
                            type="button"
                            onClick={() =>
                              onUpdateLink(activeProject.id, item.publicationId, {
                                decision: dec,
                                stage: dec === 'include' ? 'included' : dec === 'exclude' ? 'excluded' : item.stage,
                              })
                            }
                            className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                              item.decision === dec
                                ? dec === 'include'
                                  ? 'border-emerald-700 bg-emerald-700 text-white'
                                  : dec === 'exclude'
                                    ? 'border-red-700 bg-red-700 text-white'
                                    : dec === 'maybe'
                                      ? 'border-amber-600 bg-amber-600 text-white'
                                      : 'border-slate-700 bg-slate-700 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                            }`}
                          >
                            {formatDecision(dec)}
                          </button>
                        ))}

                        <select
                          aria-label="Screening stage"
                          value={item.stage}
                          onChange={(e) =>
                            onUpdateLink(activeProject.id, item.publicationId, {
                              stage: e.target.value as ScreeningStage,
                            })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                          <option value="identification">Identification</option>
                          <option value="title-abstract">Title/Abstract</option>
                          <option value="full-text">Full-text</option>
                          <option value="included">Included</option>
                          <option value="excluded">Excluded</option>
                        </select>

                        <select
                          aria-label="Relevance rating"
                          value={item.rating ?? ''}
                          onChange={(e) =>
                            onUpdateLink(activeProject.id, item.publicationId, {
                              rating: e.target.value ? Number(e.target.value) : undefined,
                            })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                          <option value="">Rating: —</option>
                          {[1, 2, 3, 4, 5].map((r) => (
                            <option key={r} value={r}>
                              Rating: {r}/5
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2 text-xs">
                        {item.decision === 'exclude' && (
                          <input
                            type="text"
                            defaultValue={item.exclusionReason ?? ''}
                            onBlur={(e) =>
                              onUpdateLink(activeProject.id, item.publicationId, {
                                exclusionReason: e.target.value,
                              })
                            }
                            placeholder="Exclusion reason (e.g. wrong population, duplicate)"
                            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        )}
                        <input
                          type="text"
                          defaultValue={item.screeningNotes}
                          onBlur={(e) =>
                            onUpdateLink(activeProject.id, item.publicationId, {
                              screeningNotes: e.target.value,
                            })
                          }
                          placeholder="Screening notes…"
                          className={`rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 ${
                            item.decision === 'exclude' ? '' : 'sm:col-span-2'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
