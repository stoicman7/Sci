import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanArxivId,
  cleanDoi,
  cleanOpenAlexId,
  cleanPmid,
  cleanScholarlyText,
  reconstructInvertedAbstract,
  titleTokenSimilarity,
} from './normalize';
import { deduplicatePublications, scoreRelevance } from './dedup';
import { exportPublicationsToCsv, exportReviewScreeningToCsv, formatCitation } from './citations';
import { detectNewPublications } from './monitoring';
import { mergeEnrichmentIntoLibraryEntry, validateBackupPayload } from './storage';
import { LibraryEntry, Publication, TrackedSearch } from '../types/research';

function makePub(overrides: Partial<Publication>): Publication {
  return {
    id: overrides.id ?? 'tmp',
    title: overrides.title ?? 'Sample Quantum Paper',
    authors: overrides.authors ?? [{ name: 'Ada Lovelace' }],
    year: overrides.year ?? 2024,
    documentType: overrides.documentType ?? 'journal-article',
    identifiers: overrides.identifiers ?? {},
    isOpenAccess: overrides.isOpenAccess ?? null,
    openAccessStatus: overrides.openAccessStatus ?? 'unknown',
    citationCount: overrides.citationCount ?? null,
    citationCounts: overrides.citationCounts ?? [],
    referenceCount: overrides.referenceCount ?? null,
    keywords: overrides.keywords ?? [],
    topics: overrides.topics ?? [],
    fullTextLocations: overrides.fullTextLocations ?? [],
    funders: overrides.funders ?? [],
    integrityFlags: overrides.integrityFlags ?? [],
    sources: overrides.sources ?? ['openalex'],
    sourceUrls: overrides.sourceUrls ?? {},
    provenance: overrides.provenance ?? [{ provider: 'openalex', fields: ['title'], retrievedAt: '2026-01-01' }],
    conflicts: overrides.conflicts ?? [],
    fieldStatus: overrides.fieldStatus ?? {},
    retrievedAt: '2026-01-01',
    ...overrides,
  };
}

test('identifier cleaning normalizes DOI, PMID, arXiv, and OpenAlex IDs', () => {
  assert.equal(cleanDoi('https://doi.org/10.1038/S41586-020-2649-2.'), '10.1038/s41586-020-2649-2');
  assert.equal(cleanDoi('not-a-doi'), undefined);
  assert.equal(cleanPmid('PMID: 32908214'), '32908214');
  assert.equal(cleanArxivId('https://arxiv.org/abs/2301.12345v3'), '2301.12345');
  assert.equal(cleanOpenAlexId('https://openalex.org/W2963403868'), 'W2963403868');
});

test('strips JATS/HTML markup and reconstructs OpenAlex inverted abstracts', () => {
  assert.equal(cleanScholarlyText('<jats:title>Abstract</jats:title><p>Hello &amp; <i>world</i>.</p>'), 'Hello & world .');
  const abs = reconstructInvertedAbstract({
    Scientific: [0],
    discovery: [1],
    requires: [2],
    evidence: [3],
  });
  assert.equal(abs, 'Scientific discovery requires evidence');
});

test('deduplication merges exact DOI matches and records citation variance conflicts', () => {
  const a = makePub({
    title: 'CRISPR Gene Editing Advances',
    identifiers: { doi: '10.1038/abc123' },
    sources: ['openalex'],
    citationCount: 100,
    citationCounts: [{ provider: 'openalex', count: 100, retrievedAt: '2026-01-01' }],
  });
  const b = makePub({
    title: 'CRISPR Gene Editing Advances',
    identifiers: { doi: '10.1038/ABC123', pmid: '12345678' },
    sources: ['pubmed'],
    abstract: 'A comprehensive abstract from PubMed.',
    citationCount: 55,
    citationCounts: [{ provider: 'europepmc', count: 55, retrievedAt: '2026-01-01' }],
  });
  const res = deduplicatePublications([a, b]);
  assert.equal(res.merged.length, 1);
  assert.equal(res.duplicatesRemoved, 1);
  assert.equal(res.merged[0].identifiers.pmid, '12345678');
  assert.equal(res.merged[0].abstract, 'A comprehensive abstract from PubMed.');
  assert.equal(res.merged[0].sources.length, 2);
  assert.ok(res.merged[0].conflicts.some((c) => c.field === 'citationCount'));
});

test('deduplication never merges distinct DOIs even with similar titles', () => {
  const a = makePub({
    title: 'Deep Learning for Protein Structure Prediction',
    identifiers: { doi: '10.1038/paper-one' },
  });
  const b = makePub({
    title: 'Deep Learning for Protein Structure Prediction',
    identifiers: { doi: '10.1038/paper-two' },
  });
  const res = deduplicatePublications([a, b]);
  assert.equal(res.merged.length, 2);
  assert.equal(res.duplicatesRemoved, 0);
});

test('fallback deduplication merges matching title + year + first author without PIDs', () => {
  const a = makePub({
    title: 'Thermodynamic Limits of Quantum Computation in Open Systems',
    year: 2023,
    authors: [{ name: 'Marie Curie' }],
    sources: ['arxiv'],
  });
  const b = makePub({
    title: 'Thermodynamic limits of quantum computation in open systems',
    year: 2024,
    authors: [{ name: 'M. Curie' }],
    sources: ['hal'],
  });
  assert.ok(titleTokenSimilarity(a.title, b.title) >= 0.99);
  const res = deduplicatePublications([a, b]);
  assert.equal(res.merged.length, 1);
  assert.equal(res.duplicatesRemoved, 1);
});

test('citation formatters emit valid APA, BibTeX, RIS, and CSV escaping', () => {
  const pub = makePub({
    title: 'Attention, Is All You Need',
    authors: [{ name: 'Ashish Vaswani' }, { name: 'Noam Shazeer' }],
    year: 2017,
    journal: 'NeurIPS',
    identifiers: { doi: '10.48550/arXiv.1706.03762' },
  });
  assert.ok(formatCitation(pub, 'apa').includes('Vaswani, A., & Shazeer, N. (2017)'));
  assert.ok(formatCitation(pub, 'bibtex').includes('@article{'));
  assert.ok(formatCitation(pub, 'ris').includes('TY  - JOUR'));
  const csv = exportPublicationsToCsv([pub]);
  assert.ok(csv.includes('"Attention, Is All You Need"'));
  const rCsv = exportReviewScreeningToCsv('Test Review', [
    {
      publicationId: pub.id,
      addedAt: '2026-01-01',
      decision: 'include',
      stage: 'included',
      screeningNotes: 'Meets PICO',
      labels: [],
      publicationSnapshot: pub,
    },
  ]);
  assert.ok(rCsv.includes('include'));
});

test('relevance scorer ranks exact DOI matches first', () => {
  const target = makePub({ title: 'Other', identifiers: { doi: '10.1000/exact' } });
  const other = makePub({ title: 'Exact matching title terms', citationCount: 5000 });
  assert.ok(scoreRelevance(target, '10.1000/exact') > scoreRelevance(other, '10.1000/exact'));
});

test('tracked search diffing is idempotent on repeat checks', () => {
  const pub1 = makePub({ id: 'doi:10.1/a', title: 'First paper on superconductors', identifiers: { doi: '10.1/a' }, year: 2024 });
  const pub2 = makePub({ id: 'doi:10.1/b', title: 'Second paper on superconductors', identifiers: { doi: '10.1/b' }, year: 2025 });

  const tracked: TrackedSearch = {
    id: 't1',
    label: 'Superconductors',
    searchQuery: {
      query: 'superconductors',
      field: 'all',
      sort: 'newest',
      providers: ['openalex'],
      page: 1,
      perProviderLimit: 10,
    },
    createdAt: '2026-01-01',
    seenIds: ['doi:10.1/a'],
    seenTitleKeys: [],
    unreadNewIds: [],
    recentNewPublications: [],
    history: [],
  };

  const firstRun = detectNewPublications(tracked, [pub1, pub2]);
  assert.equal(firstRun.newPublications.length, 1);
  assert.equal(firstRun.newPublications[0].id, 'doi:10.1/b');

  const secondRun = detectNewPublications(
    { ...tracked, seenIds: firstRun.updatedSeenIds, seenTitleKeys: firstRun.updatedSeenTitleKeys },
    [pub1, pub2]
  );
  assert.equal(secondRun.newPublications.length, 0);
});

test('enrichment merge preserves personal library annotations and validates backups', () => {
  const existing: LibraryEntry = {
    publicationId: 'doi:10.1/keep',
    publication: makePub({ id: 'doi:10.1/keep', title: 'Original Paper', identifiers: { doi: '10.1/keep' }, citationCount: 12 }),
    savedAt: '2025-06-01T00:00:00Z',
    updatedAt: '2025-06-02T00:00:00Z',
    isFavorite: true,
    isImportant: true,
    readingStatus: 'reading',
    tags: ['keystone', 'methods'],
    notes: 'Crucial baseline for Chapter 2.',
  };
  const incoming = makePub({
    id: 'doi:10.1/keep',
    title: 'Original Paper',
    identifiers: { doi: '10.1/keep', pmid: '98765432' },
    citationCount: 44,
    citationCounts: [{ provider: 'openalex', count: 44, retrievedAt: '2026-01-01' }],
    enriched: true,
    tldr: 'Concise summary.',
  });
  const merged = mergeEnrichmentIntoLibraryEntry(existing, incoming);
  assert.equal(merged.notes, 'Crucial baseline for Chapter 2.');
  assert.deepEqual(merged.tags, ['keystone', 'methods']);
  assert.equal(merged.isFavorite, true);
  assert.equal(merged.isImportant, true);
  assert.equal(merged.readingStatus, 'reading');
  assert.equal(merged.publication.citationCount, 44);
  assert.equal(merged.publication.identifiers.pmid, '98765432');

  assert.equal(validateBackupPayload(null).ok, false);
  assert.equal(validateBackupPayload({ library: 'bad' }).ok, false);
  assert.equal(validateBackupPayload({ library: [], projects: [], trackedSearches: [] }).ok, true);
});
