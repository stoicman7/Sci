import { useState } from 'react';
import { Publication } from '../types/research';
import { formatNumber } from './formatters';

interface CitationNetworkSvgProps {
  publication: Publication;
  onSelectDoi?: (doi: string) => void;
}

export function CitationNetworkSvg({ publication, onSelectDoi }: CitationNetworkSvgProps) {
  const [hovered, setHovered] = useState<{ title: string; meta: string; url?: string } | null>(null);

  const refs = (publication.references ?? []).slice(0, 8);
  const citing = (publication.citingPapers ?? []).slice(0, 8);
  const related = (publication.relatedPapers ?? []).slice(0, 6);

  if (refs.length === 0 && citing.length === 0 && related.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
        No citation graph edges loaded yet. Run multi-source enrichment to map references, citing papers, and related works.
      </div>
    );
  }

  const width = 640;
  const height = 340;
  const cx = width / 2;
  const cy = height / 2;

  const leftNodes = refs.map((item, i) => {
    const step = refs.length > 1 ? 240 / (refs.length - 1) : 0;
    return {
      x: 112,
      y: refs.length === 1 ? cy : 50 + i * step,
      item,
      kind: 'Reference',
    };
  });

  const rightNodes = citing.map((item, i) => {
    const step = citing.length > 1 ? 240 / (citing.length - 1) : 0;
    return {
      x: width - 112,
      y: citing.length === 1 ? cy : 50 + i * step,
      item,
      kind: 'Citing work',
    };
  });

  const topNodes = related.map((item, i) => {
    const span = Math.min(340, Math.max(0, (related.length - 1) * 68));
    const startX = cx - span / 2;
    return {
      x: related.length === 1 ? cx : startX + i * (span / (related.length - 1)),
      y: 44,
      item,
      kind: 'Related work',
    };
  });

  const shortTitle = (t?: string, fallback?: string) => {
    const raw = (t || fallback || 'Untitled').trim();
    return raw.length > 26 ? `${raw.slice(0, 24)}…` : raw;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span>References ({refs.length})</span>
          <span aria-hidden="true">·</span>
          <span>Related ({related.length})</span>
          <span aria-hidden="true">·</span>
          <span>Citing ({citing.length})</span>
        </div>
        <span>Hover nodes to inspect metadata</span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-[290px]" role="img" aria-label="Citation and related work network diagram">
          {/* Edges */}
          {leftNodes.map((n, i) => (
            <line
              key={`le-${i}`}
              x1={n.x + 8}
              y1={n.y}
              x2={cx - 18}
              y2={cy}
              className="stroke-slate-300 dark:stroke-slate-700"
              strokeWidth={1.25}
            />
          ))}
          {rightNodes.map((n, i) => (
            <line
              key={`re-${i}`}
              x1={cx + 18}
              y1={cy}
              x2={n.x - 8}
              y2={n.y}
              className="stroke-blue-300 dark:stroke-blue-800"
              strokeWidth={1.25}
            />
          ))}
          {topNodes.map((n, i) => (
            <line
              key={`te-${i}`}
              x1={n.x}
              y1={n.y + 8}
              x2={cx}
              y2={cy - 18}
              className="stroke-emerald-300 dark:stroke-emerald-800"
              strokeWidth={1.1}
              strokeDasharray="4 3"
            />
          ))}

          {/* Left: References */}
          {leftNodes.map((n, i) => (
            <g
              key={`l-${i}`}
              className="cursor-pointer"
              onMouseEnter={() =>
                setHovered({
                  title: n.item.title || n.item.doi || 'Referenced work',
                  meta: `Reference · ${n.item.year ?? 'n.d.'}${n.item.doi ? ` · ${n.item.doi}` : ''}`,
                  url: n.item.url,
                })
              }
              onMouseLeave={() => setHovered(null)}
              onClick={() => {
                if (n.item.doi && onSelectDoi) onSelectDoi(n.item.doi);
              }}
            >
              <circle cx={n.x} cy={n.y} r={6} className="fill-slate-500 hover:fill-slate-700 dark:fill-slate-400" />
              <text x={n.x - 10} y={n.y + 3.5} textAnchor="end" className="fill-slate-600 dark:fill-slate-300 text-[9.5px] font-sans">
                {shortTitle(n.item.title, n.item.doi)}
              </text>
            </g>
          ))}

          {/* Right: Citing papers */}
          {rightNodes.map((n, i) => (
            <g
              key={`r-${i}`}
              className="cursor-pointer"
              onMouseEnter={() =>
                setHovered({
                  title: n.item.title || n.item.doi || 'Citing publication',
                  meta: `Citing · ${n.item.year ?? 'n.d.'} · ${formatNumber(n.item.citationCount)} citations`,
                  url: n.item.url,
                })
              }
              onMouseLeave={() => setHovered(null)}
              onClick={() => {
                if (n.item.doi && onSelectDoi) onSelectDoi(n.item.doi);
              }}
            >
              <circle cx={n.x} cy={n.y} r={6} className="fill-blue-600 hover:fill-blue-800 dark:fill-blue-500" />
              <text x={n.x + 10} y={n.y + 3.5} textAnchor="start" className="fill-slate-700 dark:fill-slate-200 text-[9.5px] font-sans">
                {shortTitle(n.item.title, n.item.doi)}
              </text>
            </g>
          ))}

          {/* Top: Related works */}
          {topNodes.map((n, i) => (
            <g
              key={`t-${i}`}
              className="cursor-pointer"
              onMouseEnter={() =>
                setHovered({
                  title: n.item.title || n.item.doi || 'Related work',
                  meta: `Related · ${n.item.year ?? 'n.d.'} · ${formatNumber(n.item.citationCount)} citations`,
                  url: n.item.url,
                })
              }
              onMouseLeave={() => setHovered(null)}
              onClick={() => {
                if (n.item.doi && onSelectDoi) onSelectDoi(n.item.doi);
              }}
            >
              <circle cx={n.x} cy={n.y} r={5.5} className="fill-emerald-600 hover:fill-emerald-800 dark:fill-emerald-500" />
              <text x={n.x} y={n.y - 11} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-sans">
                {n.item.year ?? 'n.d.'}
              </text>
            </g>
          ))}

          {/* Focal publication */}
          <g>
            <circle cx={cx} cy={cy} r={18} className="fill-slate-900 dark:fill-blue-600" />
            <text x={cx} y={cy + 3.5} textAnchor="middle" className="fill-white text-[9.5px] font-mono font-semibold">
              {publication.year ?? 'DOC'}
            </text>
            <text x={cx} y={cy + 34} textAnchor="middle" className="fill-slate-900 dark:fill-slate-100 text-[10.5px] font-semibold">
              {shortTitle(publication.title)}
            </text>
          </g>
        </svg>
      </div>

      {hovered ? (
        <div className="min-h-[40px] rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="font-medium text-slate-900 dark:text-slate-100">{hovered.title}</p>
          <p className="mt-0.5 font-mono text-slate-500 dark:text-slate-400 tabular-nums">{hovered.meta}</p>
        </div>
      ) : (
        <div className="min-h-[40px] px-1 py-2 text-xs text-slate-500 dark:text-slate-400">
          Click any linked node with a DOI to run a targeted lookup in Search.
        </div>
      )}
    </div>
  );
}
