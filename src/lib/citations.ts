import { ProjectPublicationLink, Publication } from '../types/research';

export type CitationFormat = 'apa' | 'mla' | 'chicago' | 'vancouver' | 'ieee' | 'bibtex' | 'ris';

function splitName(full: string): { first: string; last: string } {
  const trimmed = full.trim();
  if (trimmed.includes(',')) {
    const [last, rest] = trimmed.split(',').map((s) => s.trim());
    return { first: rest || '', last: last || trimmed };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { first: '', last: parts[0] };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1],
  };
}

function initials(first: string): string {
  return first
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(' ');
}

function bibtexKey(pub: Publication): string {
  const author = pub.authors[0] ? splitName(pub.authors[0].name).last.replace(/[^a-zA-Z]/g, '') : 'anon';
  const year = pub.year ?? 'nd';
  const word = (pub.title.split(/\s+/).find((w) => w.replace(/[^a-zA-Z]/g, '').length > 3) ?? 'paper').replace(/[^a-zA-Z]/g, '');
  return `${author}${year}${word}`.toLowerCase();
}

export function formatCitation(pub: Publication, format: CitationFormat): string {
  const year = pub.year ? String(pub.year) : 'n.d.';
  const title = pub.title.replace(/\.$/, '');
  const journal = pub.journal ?? '';
  const volIssue = pub.volume ? `${pub.volume}${pub.issue ? `(${pub.issue})` : ''}` : '';
  const pages = pub.pages ? pub.pages : '';
  const doiUrl = pub.identifiers.doi ? `https://doi.org/${pub.identifiers.doi}` : pub.url ?? '';

  if (format === 'apa') {
    const authorStr =
      pub.authors.length === 0
        ? 'Unknown author.'
        : pub.authors
            .slice(0, 20)
            .map((a) => {
              const { first, last } = splitName(a.name);
              return first ? `${last}, ${initials(first)}` : last;
            })
            .reduce((acc, cur, idx, arr) => {
              if (idx === 0) return cur;
              if (idx === arr.length - 1) return `${acc}, & ${cur}`;
              return `${acc}, ${cur}`;
            }, '');
    const suffix = pub.authors.length > 20 ? ' et al.' : '';
    const venue = journal
      ? ` *${journal}*${volIssue ? `, ${volIssue}` : ''}${pages ? `, ${pages}` : ''}.`
      : '';
    return `${authorStr}${suffix} (${year}). ${title}.${venue}${doiUrl ? ` ${doiUrl}` : ''}`.trim();
  }

  if (format === 'mla') {
    let authorStr = 'Unknown author.';
    if (pub.authors.length === 1) {
      const { first, last } = splitName(pub.authors[0].name);
      authorStr = first ? `${last}, ${first}.` : `${last}.`;
    } else if (pub.authors.length === 2) {
      const a1 = splitName(pub.authors[0].name);
      authorStr = `${a1.last}, ${a1.first}, and ${pub.authors[1].name}.`;
    } else if (pub.authors.length > 2) {
      const a1 = splitName(pub.authors[0].name);
      authorStr = `${a1.last}, ${a1.first}, et al.`;
    }
    const parts = [
      `${authorStr} "${title}."`,
      journal ? `*${journal}*` : '',
      pub.volume ? `vol. ${pub.volume}` : '',
      pub.issue ? `no. ${pub.issue}` : '',
      String(year),
      pages ? `pp. ${pages}` : '',
      doiUrl,
    ].filter(Boolean);
    return parts.join(', ').replace(/\.,/g, '.');
  }

  if (format === 'chicago') {
    const authors = pub.authors.slice(0, 10).map((a, idx) => {
      const { first, last } = splitName(a.name);
      if (idx === 0) return first ? `${last}, ${first}` : last;
      return a.name;
    });
    const authorStr = authors.length === 0 ? 'Unknown author' : authors.join(', ');
    return `${authorStr}. ${year}. "${title}." ${journal ? `*${journal}* ` : ''}${pub.volume ?? ''}${pub.issue ? ` (${pub.issue})` : ''}${pages ? `: ${pages}` : ''}.${doiUrl ? ` ${doiUrl}` : ''}`.replace(/\s+/g, ' ').trim();
  }

  if (format === 'vancouver') {
    const authors = pub.authors
      .slice(0, 6)
      .map((a) => {
        const { first, last } = splitName(a.name);
        const init = first.split(/[\s-]+/).filter(Boolean).map((p) => p[0].toUpperCase()).join('');
        return `${last} ${init}`.trim();
      })
      .join(', ');
    const etAl = pub.authors.length > 6 ? ', et al' : '';
    const ref = `${authors}${etAl}. ${title}. ${journal ? `${journal}. ` : ''}${year}${pub.volume ? `;${pub.volume}` : ''}${pub.issue ? `(${pub.issue})` : ''}${pages ? `:${pages}` : ''}.`;
    return `${ref}${pub.identifiers.doi ? ` doi:${pub.identifiers.doi}` : ''}`.trim();
  }

  if (format === 'ieee') {
    const authors = pub.authors
      .slice(0, 6)
      .map((a) => {
        const { first, last } = splitName(a.name);
        return first ? `${initials(first)} ${last}` : last;
      })
      .join(', ');
    const etAl = pub.authors.length > 6 ? ' et al.' : '';
    return `${authors}${etAl}, "${title}," ${journal ? `*${journal}*, ` : ''}${pub.volume ? `vol. ${pub.volume}, ` : ''}${pub.issue ? `no. ${pub.issue}, ` : ''}${pages ? `pp. ${pages}, ` : ''}${year}.${pub.identifiers.doi ? ` doi: ${pub.identifiers.doi}.` : ''}`;
  }

  if (format === 'bibtex') {
    const entryType = pub.documentType === 'conference-paper' ? 'inproceedings' : pub.documentType === 'book' ? 'book' : pub.documentType === 'thesis' ? 'phdthesis' : 'article';
    const authors = pub.authors.map((a) => {
      const { first, last } = splitName(a.name);
      return first ? `${last}, ${first}` : last;
    }).join(' and ');
    const lines = [
      `@${entryType}{${bibtexKey(pub)},`,
      `  title = {${title}},`,
      authors ? `  author = {${authors}},` : '',
      journal ? `  journal = {${journal}},` : '',
      pub.year ? `  year = {${pub.year}},` : '',
      pub.volume ? `  volume = {${pub.volume}},` : '',
      pub.issue ? `  number = {${pub.issue}},` : '',
      pages ? `  pages = {${pages}},` : '',
      pub.identifiers.doi ? `  doi = {${pub.identifiers.doi}},` : '',
      pub.url ? `  url = {${pub.url}},` : '',
      `}`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  // RIS
  const lines = [
    `TY  - ${pub.documentType === 'conference-paper' ? 'CONF' : pub.documentType === 'book' ? 'BOOK' : 'JOUR'}`,
    `TI  - ${title}`,
    ...pub.authors.map((a) => {
      const { first, last } = splitName(a.name);
      return `AU  - ${first ? `${last}, ${first}` : last}`;
    }),
    journal ? `JO  - ${journal}` : '',
    pub.year ? `PY  - ${pub.year}` : '',
    pub.volume ? `VL  - ${pub.volume}` : '',
    pub.issue ? `IS  - ${pub.issue}` : '',
    pub.identifiers.doi ? `DO  - ${pub.identifiers.doi}` : '',
    pub.abstract ? `AB  - ${pub.abstract}` : '',
    pub.url ? `UR  - ${pub.url}` : '',
    'ER  - ',
  ].filter(Boolean);
  return lines.join('\n');
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportPublicationsToCsv(publications: Publication[]): string {
  const headers = [
    'ID',
    'Title',
    'Authors',
    'Year',
    'Journal',
    'Type',
    'DOI',
    'PMID',
    'arXiv',
    'Citations',
    'OpenAccess',
    'Sources',
    'IntegrityFlags',
    'URL',
  ];
  const rows = publications.map((p) => [
    p.id,
    p.title,
    p.authors.map((a) => a.name).join('; '),
    p.year ?? '',
    p.journal ?? '',
    p.documentType,
    p.identifiers.doi ?? '',
    p.identifiers.pmid ?? '',
    p.identifiers.arxivId ?? '',
    p.citationCount ?? '',
    p.isOpenAccess === null ? 'unknown' : p.isOpenAccess ? 'yes' : 'no',
    p.sources.join('; '),
    p.integrityFlags.map((f) => f.label).join('; '),
    p.url ?? '',
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function exportReviewScreeningToCsv(projectName: string, items: ProjectPublicationLink[]): string {
  const headers = [
    'Project',
    'Title',
    'Authors',
    'Year',
    'Journal',
    'DOI',
    'PMID',
    'Stage',
    'Decision',
    'ExclusionReason',
    'Rating',
    'Labels',
    'ScreeningNotes',
    'ReviewedAt',
  ];
  const rows = items.map((item) => {
    const p = item.publicationSnapshot;
    return [
      projectName,
      p.title,
      p.authors.map((a) => a.name).join('; '),
      p.year ?? '',
      p.journal ?? '',
      p.identifiers.doi ?? '',
      p.identifiers.pmid ?? '',
      item.stage,
      item.decision,
      item.exclusionReason ?? '',
      item.rating ?? '',
      item.labels.join('; '),
      item.screeningNotes,
      item.reviewedAt ?? '',
    ];
  });
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
