import { DocumentType, OpenAccessStatus, PublicationIdentifiers } from '../types/research';

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: '…',
  copy: '©',
  reg: '®',
  deg: '°',
  plusmn: '±',
  times: '×',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  mu: 'μ',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => HTML_ENTITY_MAP[name.toLowerCase()] ?? full);
}

/**
 * Strips JATS / XML / HTML markup from scholarly titles and abstracts safely.
 */
export function cleanScholarlyText(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const decoded = decodeHtmlEntities(raw)
    .replace(/<jats:title[^>]*>.*?<\/jats:title>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return decoded.length > 0 ? decoded : undefined;
}

export function cleanDoi(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  let value = raw.trim();
  value = value.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  value = value.replace(/^doi:\s*/i, '');
  value = value.replace(/[.,;)\]]+$/, '');
  value = value.toLowerCase();
  if (!/^10\.\d{4,9}\/\S+$/.test(value)) return undefined;
  return value;
}

export function cleanPmid(raw?: string | number | null): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = String(raw).trim().replace(/^pmid:\s*/i, '');
  return /^\d{4,10}$/.test(str) ? str : undefined;
}

export function cleanPmcid(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const match = raw.trim().toUpperCase().match(/(PMC\d{4,10})/);
  return match ? match[1] : undefined;
}

export function cleanArxivId(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  let str = raw.trim();
  str = str.replace(/^https?:\/\/arxiv\.org\/(abs|pdf)\//i, '');
  str = str.replace(/^arxiv:\s*/i, '');
  str = str.replace(/\.pdf$/i, '');
  str = str.replace(/v\d+$/i, ''); // Strip version suffix for dedup stability
  // Modern format: 2301.12345 ; legacy: hep-th/9901001
  if (/^\d{4}\.\d{4,5}$/.test(str) || /^[a-z-]+(\.[a-z-]+)?\/\d{7}$/i.test(str)) {
    return str.toLowerCase();
  }
  return undefined;
}

export function cleanOpenAlexId(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const match = raw.trim().match(/(W\d{5,15})/i);
  return match ? match[1].toUpperCase() : undefined;
}

export function cleanOrcid(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const match = raw.trim().match(/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])/i);
  return match ? match[1].toUpperCase() : undefined;
}

/**
 * Reconstruct plain abstract text from OpenAlex inverted index format.
 */
export function reconstructInvertedAbstract(index?: Record<string, number[]> | null): string | undefined {
  if (!index || typeof index !== 'object') return undefined;
  const positions: Array<[number, string]> = [];
  for (const [word, locs] of Object.entries(index)) {
    if (!Array.isArray(locs)) continue;
    for (const pos of locs) {
      if (typeof pos === 'number' && Number.isFinite(pos) && pos >= 0 && pos < 50000) {
        positions.push([pos, word]);
      }
    }
  }
  if (positions.length === 0) return undefined;
  positions.sort((a, b) => a[0] - b[0]);
  return cleanScholarlyText(positions.map(([, w]) => w).join(' '));
}

export function normalizeTitleKey(title?: string | null): string {
  if (!title) return '';
  return cleanScholarlyText(title)
    ?.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(the|a|an|of|in|on|for|to|with|by|and|or|from|at|as|is|are)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() ?? '';
}

export function extractYear(raw?: string | number | null): number | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'number') {
    return raw >= 1600 && raw <= 2100 ? Math.floor(raw) : undefined;
  }
  const match = String(raw).match(/\b(1[6-9]\d{2}|20\d{2}|2100)\b/);
  return match ? parseInt(match[1], 10) : undefined;
}

export function extractSurname(fullName?: string): string {
  if (!fullName) return '';
  const cleaned = fullName.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!cleaned) return '';
  if (cleaned.includes(',')) {
    return cleaned.split(',')[0].replace(/[^a-z0-9]/g, '');
  }
  const parts = cleaned.split(/\s+/);
  return (parts[parts.length - 1] ?? '').replace(/[^a-z0-9]/g, '');
}

/**
 * Token Jaccard similarity for fallback duplicate matching when PIDs are absent.
 */
export function titleTokenSimilarity(a: string, b: string): number {
  const keyA = normalizeTitleKey(a);
  const keyB = normalizeTitleKey(b);
  if (!keyA || !keyB) return 0;
  if (keyA === keyB) return 1;
  const setA = new Set(keyA.split(' ').filter((t) => t.length > 1));
  const setB = new Set(keyB.split(' ').filter((t) => t.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function normalizeDocumentType(raw?: string | null): DocumentType {
  if (!raw) return 'other';
  const v = raw.toLowerCase();
  if (v.includes('retract')) return 'retraction';
  if (v.includes('erratum') || v.includes('corrigend') || v.includes('correction')) return 'erratum';
  if (v.includes('preprint') || v.includes('posted-content') || v.includes('ppr')) return 'preprint';
  if (v.includes('review') && !v.includes('peer-review')) return 'review';
  if (v.includes('proceedings') || v.includes('conference') || v.includes('comm')) return 'conference-paper';
  if (v.includes('book-chapter') || v.includes('chap')) return 'book-chapter';
  if (v.includes('book') || v.includes('monograph') || v.includes('ouv')) return 'book';
  if (v.includes('thesis') || v.includes('dissertation') || v.includes('these')) return 'thesis';
  if (v.includes('dataset') || v.includes('data')) return 'dataset';
  if (v.includes('clinical') || v.includes('trial')) return 'clinical-trial';
  if (v.includes('report')) return 'report';
  if (v.includes('article') || v.includes('journal') || v.includes('art')) return 'journal-article';
  return 'other';
}

export function normalizeOpenAccessStatus(raw?: string | null, isOa?: boolean | null): OpenAccessStatus {
  if (raw) {
    const v = raw.toLowerCase();
    if (v === 'gold' || v === 'diamond') return 'gold';
    if (v === 'green') return 'green';
    if (v === 'hybrid') return 'hybrid';
    if (v === 'bronze') return 'bronze';
    if (v === 'closed') return 'closed';
  }
  if (isOa === false) return 'closed';
  return 'unknown';
}

export function buildCanonicalId(identifiers: PublicationIdentifiers, title: string, year?: number): string {
  if (identifiers.doi) return `doi:${identifiers.doi.toLowerCase()}`;
  if (identifiers.pmid) return `pmid:${identifiers.pmid}`;
  if (identifiers.arxivId) return `arxiv:${identifiers.arxivId.toLowerCase()}`;
  if (identifiers.pmcid) return `pmcid:${identifiers.pmcid.toUpperCase()}`;
  if (identifiers.openAlexId) return `oa:${identifiers.openAlexId.toUpperCase()}`;
  if (identifiers.halId) return `hal:${identifiers.halId}`;
  if (identifiers.openAireId) return `oaire:${identifiers.openAireId}`;
  if (identifiers.doajId) return `doaj:${identifiers.doajId}`;
  const tKey = normalizeTitleKey(title).slice(0, 64).replace(/\s+/g, '-');
  return `title:${tKey || 'untitled'}:${year ?? 'nd'}`;
}

export function safeExternalUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function isValidDoiQuery(input: string): boolean {
  return Boolean(cleanDoi(input));
}
