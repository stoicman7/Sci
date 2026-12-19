import {
  AnyProviderId,
  ConflictRecord,
  DocumentType,
  IntegrityFlag,
  Publication,
  PublicationIdentifiers,
} from '../types/research';
import {
  buildCanonicalId,
  cleanArxivId,
  cleanDoi,
  cleanOpenAlexId,
  cleanPmcid,
  cleanPmid,
  extractSurname,
  normalizeTitleKey,
  titleTokenSimilarity,
} from './normalize';

const PROVIDER_QUALITY_RANK: Partial<Record<AnyProviderId, number>> = {
  openalex: 100,
  crossref: 96,
  europepmc: 94,
  pubmed: 92,
  semanticscholar: 90,
  unpaywall: 88,
  icite: 85,
  doaj: 80,
  openaire: 78,
  arxiv: 76,
  biorxiv: 75,
  medrxiv: 75,
  hal: 72,
  opencitations: 70,
};

function mergeIdentifiers(a: PublicationIdentifiers, b: PublicationIdentifiers): PublicationIdentifiers {
  return {
    doi: cleanDoi(a.doi) ?? cleanDoi(b.doi),
    pmid: cleanPmid(a.pmid) ?? cleanPmid(b.pmid),
    pmcid: cleanPmcid(a.pmcid) ?? cleanPmcid(b.pmcid),
    arxivId: cleanArxivId(a.arxivId) ?? cleanArxivId(b.arxivId),
    openAlexId: cleanOpenAlexId(a.openAlexId) ?? cleanOpenAlexId(b.openAlexId),
    semanticScholarId: a.semanticScholarId ?? b.semanticScholarId,
    openAireId: a.openAireId ?? b.openAireId,
    halId: a.halId ?? b.halId,
    doajId: a.doajId ?? b.doajId,
  };
}

function shareIdentifier(a: Publication, b: Publication): boolean {
  if (a.identifiers.doi && b.identifiers.doi && a.identifiers.doi.toLowerCase() === b.identifiers.doi.toLowerCase()) {
    return true;
  }
  if (a.identifiers.pmid && b.identifiers.pmid && a.identifiers.pmid === b.identifiers.pmid) {
    return true;
  }
  if (a.identifiers.pmcid && b.identifiers.pmcid && a.identifiers.pmcid.toUpperCase() === b.identifiers.pmcid.toUpperCase()) {
    return true;
  }
  if (a.identifiers.arxivId && b.identifiers.arxivId && a.identifiers.arxivId.toLowerCase() === b.identifiers.arxivId.toLowerCase()) {
    return true;
  }
  if (a.identifiers.openAlexId && b.identifiers.openAlexId && a.identifiers.openAlexId === b.identifiers.openAlexId) {
    return true;
  }
  return false;
}

function areFallbackDuplicates(a: Publication, b: Publication): boolean {
  // Never merge two papers that have distinct DOIs
  if (a.identifiers.doi && b.identifiers.doi && a.identifiers.doi.toLowerCase() !== b.identifiers.doi.toLowerCase()) {
    return false;
  }
  if (a.identifiers.pmid && b.identifiers.pmid && a.identifiers.pmid !== b.identifiers.pmid) {
    return false;
  }

  const keyA = normalizeTitleKey(a.title);
  const keyB = normalizeTitleKey(b.title);
  if (!keyA || !keyB || Math.min(keyA.length, keyB.length) < 18) return false;

  const yearCompatible =
    a.year === undefined || b.year === undefined || Math.abs(a.year - b.year) <= 1;
  if (!yearCompatible) return false;

  if (keyA === keyB) return true;

  const sim = titleTokenSimilarity(a.title, b.title);
  if (sim >= 0.92) return true;
  if (sim >= 0.82) {
    const surA = extractSurname(a.authors[0]?.family || a.authors[0]?.name);
    const surB = extractSurname(b.authors[0]?.family || b.authors[0]?.name);
    if (surA && surB && surA === surB) return true;
  }
  return false;
}

function mergeIntegrityFlags(a: IntegrityFlag[], b: IntegrityFlag[]): IntegrityFlag[] {
  const seen = new Set<string>();
  const out: IntegrityFlag[] = [];
  for (const flag of [...a, ...b]) {
    const k = `${flag.type}|${flag.source}|${flag.referenceDoi ?? ''}|${flag.label}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(flag);
    }
  }
  return out;
}

function recordConflict(
  conflicts: ConflictRecord[],
  field: ConflictRecord['field'],
  providerA: AnyProviderId,
  valueA: string | number | boolean,
  providerB: AnyProviderId,
  valueB: string | number | boolean
) {
  let existing = conflicts.find((c) => c.field === field);
  if (!existing) {
    existing = {
      field,
      values: [{ provider: providerA, value: valueA }],
    };
    conflicts.push(existing);
  }
  if (!existing.values.some((v) => v.provider === providerB && v.value === valueB)) {
    existing.values.push({ provider: providerB, value: valueB });
  }
}

function pickHigherRankProvider(a: Publication, b: Publication): [Publication, Publication] {
  const rankA = Math.max(...a.sources.map((s) => PROVIDER_QUALITY_RANK[s] ?? 50), 50);
  const rankB = Math.max(...b.sources.map((s) => PROVIDER_QUALITY_RANK[s] ?? 50), 50);
  return rankA >= rankB ? [a, b] : [b, a];
}

function pickBetterDocumentType(a: DocumentType, b: DocumentType): DocumentType {
  const priority: Record<DocumentType, number> = {
    retraction: 100,
    erratum: 95,
    review: 85,
    'journal-article': 80,
    'conference-paper': 75,
    'clinical-trial': 72,
    'book-chapter': 70,
    book: 68,
    preprint: 65,
    thesis: 60,
    report: 55,
    dataset: 50,
    other: 10,
  };
  return (priority[a] ?? 0) >= (priority[b] ?? 0) ? a : b;
}

export function mergeTwoPublications(first: Publication, second: Publication): Publication {
  const [primary, secondary] = pickHigherRankProvider(first, second);
  const identifiers = mergeIdentifiers(primary.identifiers, secondary.identifiers);
  const conflicts: ConflictRecord[] = [...primary.conflicts];

  for (const sc of secondary.conflicts) {
    const existing = conflicts.find((c) => c.field === sc.field);
    if (!existing) {
      conflicts.push({ ...sc, values: [...sc.values] });
    } else {
      for (const val of sc.values) {
        if (!existing.values.some((ev) => ev.provider === val.provider && ev.value === val.value)) {
          existing.values.push(val);
        }
      }
    }
  }

  const pSrc = primary.sources[0] ?? primary.provenance[0]?.provider ?? 'openalex';
  const sSrc = secondary.sources[0] ?? secondary.provenance[0]?.provider ?? 'crossref';

  // Detect year conflict (>1 year apart)
  if (primary.year !== undefined && secondary.year !== undefined && Math.abs(primary.year - secondary.year) > 1) {
    recordConflict(conflicts, 'year', pSrc, primary.year, sSrc, secondary.year);
  }

  // Detect OA conflict (verified true vs verified false)
  if (primary.isOpenAccess !== null && secondary.isOpenAccess !== null && primary.isOpenAccess !== secondary.isOpenAccess) {
    recordConflict(conflicts, 'openAccess', pSrc, primary.isOpenAccess, sSrc, secondary.isOpenAccess);
  }

  // Merge citation counts transparently without hiding disagreements
  const citationCountsMap = new Map<string, { provider: AnyProviderId; count: number; retrievedAt: string; note?: string }>();
  for (const entry of [...primary.citationCounts, ...secondary.citationCounts]) {
    const prev = citationCountsMap.get(entry.provider);
    if (!prev || entry.count > prev.count) {
      citationCountsMap.set(entry.provider, entry);
    }
  }
  const citationCounts = Array.from(citationCountsMap.values());
  if (citationCounts.length >= 2) {
    const counts = citationCounts.map((c) => c.count);
    const maxC = Math.max(...counts);
    const minC = Math.min(...counts);
    // Flag meaningful disagreement (>25% and >5 citations difference)
    if (maxC - minC > 5 && maxC > 0 && (maxC - minC) / maxC > 0.25) {
      for (const c of citationCounts) {
        const existing = conflicts.find((cf) => cf.field === 'citationCount');
        if (!existing) {
          conflicts.push({
            field: 'citationCount',
            values: [{ provider: c.provider, value: c.count }],
          });
        } else if (!existing.values.some((ev) => ev.provider === c.provider)) {
          existing.values.push({ provider: c.provider, value: c.count });
        }
      }
    }
  }

  // Pick richest abstract
  const abstract =
    (primary.abstract?.length ?? 0) >= (secondary.abstract?.length ?? 0)
      ? primary.abstract ?? secondary.abstract
      : secondary.abstract ?? primary.abstract;

  // Pick richest author list (preferring ORCID/affiliation coverage)
  const scoreAuthors = (list: Publication['authors']) =>
    list.length +
    list.filter((a) => Boolean(a.orcid)).length * 2 +
    list.filter((a) => (a.affiliations?.length ?? 0) > 0).length;
  const authors =
    scoreAuthors(primary.authors) >= scoreAuthors(secondary.authors)
      ? primary.authors.length > 0
        ? primary.authors
        : secondary.authors
      : secondary.authors;

  const sources = Array.from(new Set([...primary.sources, ...secondary.sources]));
  const sourceUrls = { ...secondary.sourceUrls, ...primary.sourceUrls };
  const provenance = [...primary.provenance];
  for (const prov of secondary.provenance) {
    if (!provenance.some((p) => p.provider === prov.provider && p.retrievedAt === prov.retrievedAt)) {
      provenance.push(prov);
    }
  }

  const fullTextSeen = new Set<string>();
  const fullTextLocations = [...primary.fullTextLocations, ...secondary.fullTextLocations].filter((loc) => {
    const key = loc.pdfUrl || loc.url;
    if (!key || fullTextSeen.has(key)) return false;
    fullTextSeen.add(key);
    return true;
  });

  const topicSeen = new Set<string>();
  const topics = [...primary.topics, ...secondary.topics].filter((t) => {
    const k = t.name.toLowerCase();
    if (topicSeen.has(k)) return false;
    topicSeen.add(k);
    return true;
  });

  const keywords = Array.from(new Set([...primary.keywords, ...secondary.keywords].map((k) => k.trim()).filter(Boolean)));
  const funders = [...primary.funders];
  for (const f of secondary.funders) {
    if (!funders.some((ef) => ef.name.toLowerCase() === f.name.toLowerCase())) {
      funders.push(f);
    }
  }

  const maxCitation = citationCounts.length > 0 ? Math.max(...citationCounts.map((c) => c.count)) : null;
  const isOpenAccess =
    primary.isOpenAccess === true || secondary.isOpenAccess === true
      ? true
      : primary.isOpenAccess === false || secondary.isOpenAccess === false
        ? false
        : null;

  const openAccessStatus =
    primary.openAccessStatus !== 'unknown' && primary.openAccessStatus !== 'closed'
      ? primary.openAccessStatus
      : secondary.openAccessStatus !== 'unknown' && secondary.openAccessStatus !== 'closed'
        ? secondary.openAccessStatus
        : isOpenAccess === false
          ? 'closed'
          : 'unknown';

  const year = primary.year ?? secondary.year;
  const title = primary.title.length >= secondary.title.length ? primary.title : secondary.title;
  const docType = pickBetterDocumentType(primary.documentType, secondary.documentType);

  return {
    ...primary,
    id: buildCanonicalId(identifiers, title, year),
    title,
    abstract,
    authors,
    year,
    publishedDate: primary.publishedDate ?? secondary.publishedDate,
    journal: primary.journal ?? secondary.journal,
    volume: primary.volume ?? secondary.volume,
    issue: primary.issue ?? secondary.issue,
    pages: primary.pages ?? secondary.pages,
    publisher: primary.publisher ?? secondary.publisher,
    language: primary.language ?? secondary.language,
    documentType: docType,
    identifiers,
    url: primary.url ?? secondary.url,
    pdfUrl: primary.pdfUrl ?? secondary.pdfUrl ?? fullTextLocations.find((l) => l.pdfUrl)?.pdfUrl,
    isOpenAccess,
    openAccessStatus,
    license: primary.license ?? secondary.license,
    citationCount: maxCitation ?? primary.citationCount ?? secondary.citationCount ?? null,
    citationCounts,
    referenceCount: Math.max(primary.referenceCount ?? -1, secondary.referenceCount ?? -1) >= 0
      ? Math.max(primary.referenceCount ?? 0, secondary.referenceCount ?? 0)
      : null,
    influentialCitationCount: primary.influentialCitationCount ?? secondary.influentialCitationCount,
    tldr: primary.tldr ?? secondary.tldr,
    keywords,
    topics,
    fullTextLocations,
    funders,
    integrityFlags: mergeIntegrityFlags(primary.integrityFlags, secondary.integrityFlags),
    sources,
    sourceUrls,
    provenance,
    conflicts,
    fieldStatus: {
      abstract: abstract ? 'verified' : 'missing',
      doi: identifiers.doi ? 'verified' : 'missing',
      pmid: identifiers.pmid ? 'verified' : 'missing',
      journal: (primary.journal ?? secondary.journal) ? 'verified' : 'missing',
      year: conflicts.some((c) => c.field === 'year')
        ? 'conflict'
        : year
          ? 'verified'
          : 'missing',
      citationCount: conflicts.some((c) => c.field === 'citationCount')
        ? 'conflict'
        : maxCitation !== null
          ? 'verified'
          : 'missing',
      openAccess: conflicts.some((c) => c.field === 'openAccess')
        ? 'conflict'
        : isOpenAccess !== null
          ? 'verified'
          : 'missing',
      authors: authors.length > 0 ? 'verified' : 'missing',
    },
    mergedCount: (primary.mergedCount ?? 1) + (secondary.mergedCount ?? 1),
    queryBridgeNote: primary.queryBridgeNote ?? secondary.queryBridgeNote,
  };
}

export interface DeduplicationResult {
  merged: Publication[];
  duplicatesRemoved: number;
}

/**
 * Deduplicate publications using multi-tier identifier matching (DOI, PMID, PMCID, arXiv, OpenAlex)
 * plus conservative fallback title + year + first-author surname matching.
 */
export function deduplicatePublications(input: Publication[]): DeduplicationResult {
  const merged: Publication[] = [];
  const doiIndex = new Map<string, number>();
  const pmidIndex = new Map<string, number>();
  const pmcidIndex = new Map<string, number>();
  const arxivIndex = new Map<string, number>();
  const openAlexIndex = new Map<string, number>();
  const titleIndex = new Map<string, number[]>();

  const registerIndices = (pub: Publication, idx: number) => {
    if (pub.identifiers.doi) doiIndex.set(pub.identifiers.doi.toLowerCase(), idx);
    if (pub.identifiers.pmid) pmidIndex.set(pub.identifiers.pmid, idx);
    if (pub.identifiers.pmcid) pmcidIndex.set(pub.identifiers.pmcid.toUpperCase(), idx);
    if (pub.identifiers.arxivId) arxivIndex.set(pub.identifiers.arxivId.toLowerCase(), idx);
    if (pub.identifiers.openAlexId) openAlexIndex.set(pub.identifiers.openAlexId, idx);
    const tk = normalizeTitleKey(pub.title).slice(0, 28);
    if (tk.length >= 12) {
      const bucket = titleIndex.get(tk) ?? [];
      if (!bucket.includes(idx)) bucket.push(idx);
      titleIndex.set(tk, bucket);
    }
  };

  let duplicatesRemoved = 0;

  for (const raw of input) {
    const pub: Publication = {
      ...raw,
      identifiers: {
        ...raw.identifiers,
        doi: cleanDoi(raw.identifiers.doi),
        pmid: cleanPmid(raw.identifiers.pmid),
        pmcid: cleanPmcid(raw.identifiers.pmcid),
        arxivId: cleanArxivId(raw.identifiers.arxivId),
        openAlexId: cleanOpenAlexId(raw.identifiers.openAlexId),
      },
    };
    pub.id = buildCanonicalId(pub.identifiers, pub.title, pub.year);

    let matchIdx: number | undefined;
    if (pub.identifiers.doi) matchIdx = doiIndex.get(pub.identifiers.doi.toLowerCase());
    if (matchIdx === undefined && pub.identifiers.pmid) matchIdx = pmidIndex.get(pub.identifiers.pmid);
    if (matchIdx === undefined && pub.identifiers.pmcid) matchIdx = pmcidIndex.get(pub.identifiers.pmcid.toUpperCase());
    if (matchIdx === undefined && pub.identifiers.arxivId) matchIdx = arxivIndex.get(pub.identifiers.arxivId.toLowerCase());
    if (matchIdx === undefined && pub.identifiers.openAlexId) matchIdx = openAlexIndex.get(pub.identifiers.openAlexId);

    // Fallback check against title prefix bucket, then full scan only if small
    if (matchIdx === undefined) {
      const tk = normalizeTitleKey(pub.title).slice(0, 28);
      const candidates = tk.length >= 12 ? (titleIndex.get(tk) ?? []) : [];
      for (const idx of candidates) {
        if (shareIdentifier(merged[idx], pub) || areFallbackDuplicates(merged[idx], pub)) {
          matchIdx = idx;
          break;
        }
      }
      if (matchIdx === undefined && merged.length <= 200) {
        for (let i = 0; i < merged.length; i += 1) {
          if (areFallbackDuplicates(merged[i], pub)) {
            matchIdx = i;
            break;
          }
        }
      }
    }

    if (matchIdx !== undefined) {
      const combined = mergeTwoPublications(merged[matchIdx], pub);
      merged[matchIdx] = combined;
      registerIndices(combined, matchIdx);
      duplicatesRemoved += 1;
    } else {
      const newIdx = merged.length;
      merged.push({ ...pub, mergedCount: pub.mergedCount ?? 1 });
      registerIndices(pub, newIdx);
    }
  }

  return { merged, duplicatesRemoved };
}

/**
 * Simple relevance scoring combining exact phrase match, token coverage, multi-provider corroboration,
 * metadata completeness, and light citation boost.
 */
export function scoreRelevance(pub: Publication, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return pub.citationCount ?? 0;

  // Exact DOI query match always wins
  const cleanedDoiQuery = cleanDoi(q);
  if (cleanedDoiQuery && pub.identifiers.doi === cleanedDoiQuery) {
    return 10000;
  }

  const titleLower = pub.title.toLowerCase();
  const absLower = (pub.abstract ?? '').toLowerCase();
  const tokens = q.split(/\s+/).filter((t) => t.length > 2);

  let score = 0;
  if (titleLower.includes(q)) score += 60;
  if (absLower.includes(q)) score += 20;

  if (tokens.length > 0) {
    let titleHits = 0;
    let absHits = 0;
    for (const token of tokens) {
      if (titleLower.includes(token)) titleHits += 1;
      if (absLower.includes(token)) absHits += 1;
    }
    score += (titleHits / tokens.length) * 40;
    score += (absHits / tokens.length) * 15;
  }

  // Corroboration across providers signals importance and reliability
  score += Math.min(pub.sources.length * 6, 24);
  if (pub.identifiers.doi) score += 4;
  if (pub.abstract && pub.abstract.length > 80) score += 3;
  if (pub.citationCount && pub.citationCount > 0) {
    score += Math.min(Math.log10(pub.citationCount + 1) * 5, 18);
  }
  return Math.round(score * 10) / 10;
}
