import {
  Author,
  DocumentType,
  FullTextLocation,
  IntegrityFlag,
  LiteratureProviderId,
  ProviderSearchStatus,
  Publication,
  SearchQuery,
} from '../../src/types/research';
import {
  buildCanonicalId,
  cleanArxivId,
  cleanDoi,
  cleanOpenAlexId,
  cleanOrcid,
  cleanPmcid,
  cleanPmid,
  cleanScholarlyText,
  extractYear,
  normalizeDocumentType,
  normalizeOpenAccessStatus,
  reconstructInvertedAbstract,
  safeExternalUrl,
} from '../../src/lib/normalize';
import { deduplicatePublications, scoreRelevance } from '../../src/lib/dedup';
import { fetchWithCache, getContactEmail } from '../http';
import { extractAllTags, extractAttrValues, extractBlocks, extractFirstTag, extractTagWithAttr } from '../xml';

function nowIso(): string {
  return new Date().toISOString();
}

function makeBasePublication(partial: Partial<Publication> & { title: string; source: LiteratureProviderId }): Publication {
  const identifiers = partial.identifiers ?? {};
  const retrievedAt = partial.retrievedAt ?? nowIso();
  const title = cleanScholarlyText(partial.title) ?? partial.title.trim();
  const year = partial.year ?? extractYear(partial.publishedDate);
  const id = buildCanonicalId(identifiers, title, year);
  const sourceUrl = partial.sourceUrls?.[partial.source] ?? partial.url;
  return {
    id,
    title,
    abstract: cleanScholarlyText(partial.abstract),
    authors: partial.authors ?? [],
    year,
    publishedDate: partial.publishedDate,
    journal: cleanScholarlyText(partial.journal),
    volume: partial.volume,
    issue: partial.issue,
    pages: partial.pages,
    publisher: cleanScholarlyText(partial.publisher),
    language: partial.language,
    documentType: partial.documentType ?? 'journal-article',
    identifiers,
    url: safeExternalUrl(partial.url),
    pdfUrl: safeExternalUrl(partial.pdfUrl),
    isOpenAccess: partial.isOpenAccess ?? null,
    openAccessStatus: partial.openAccessStatus ?? 'unknown',
    license: partial.license,
    citationCount: partial.citationCount ?? null,
    citationCounts: partial.citationCounts ?? [],
    referenceCount: partial.referenceCount ?? null,
    keywords: partial.keywords ?? [],
    topics: partial.topics ?? [],
    fullTextLocations: partial.fullTextLocations ?? [],
    funders: partial.funders ?? [],
    integrityFlags: partial.integrityFlags ?? [],
    sources: [partial.source],
    sourceUrls: sourceUrl ? { [partial.source]: sourceUrl } : {},
    provenance: [
      {
        provider: partial.source,
        fields: partial.provenance?.[0]?.fields ?? ['title', 'authors', 'identifiers'],
        retrievedAt,
        url: sourceUrl,
      },
    ],
    conflicts: [],
    fieldStatus: {
      abstract: partial.abstract ? 'verified' : 'missing',
      doi: identifiers.doi ? 'verified' : 'missing',
      pmid: identifiers.pmid ? 'verified' : 'missing',
      journal: partial.journal ? 'verified' : 'missing',
      year: year ? 'verified' : 'missing',
      citationCount: partial.citationCount !== null && partial.citationCount !== undefined ? 'verified' : 'missing',
      openAccess: partial.isOpenAccess !== null && partial.isOpenAccess !== undefined ? 'verified' : 'missing',
      authors: (partial.authors?.length ?? 0) > 0 ? 'verified' : 'missing',
    },
    retrievedAt,
    queryBridgeNote: partial.queryBridgeNote,
  };
}

// ---------------------------------------------------------------------------
// 1. OpenAlex
// ---------------------------------------------------------------------------
async function searchOpenAlex(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 30);
  const filters: string[] = [];
  const doiQuery = q.field === 'doi' ? cleanDoi(q.query) : cleanDoi(q.query);

  const params = new URLSearchParams();
  params.set('mailto', getContactEmail());
  if (process.env.OPENALEX_API_KEY?.trim()) {
    params.set('api_key', process.env.OPENALEX_API_KEY.trim());
  }
  params.set('per-page', String(limit));
  params.set('page', String(Math.max(1, q.page)));

  if (doiQuery) {
    filters.push(`doi:https://doi.org/${doiQuery}`);
  } else if (q.field === 'title') {
    filters.push(`title.search:${q.query}`);
  } else if (q.field === 'author') {
    params.set('search', q.query);
  } else if (q.field === 'journal') {
    filters.push(`primary_location.source.display_name.search:${q.query}`);
  } else {
    params.set('search', q.query);
  }

  if (q.yearFrom) filters.push(`from_publication_date:${q.yearFrom}-01-01`);
  if (q.yearTo) filters.push(`to_publication_date:${q.yearTo}-12-31`);
  if (q.openAccessOnly) filters.push('is_oa:true');
  if (q.documentType === 'preprint') filters.push('type:preprint');
  if (q.documentType === 'review') filters.push('type:review');
  if (q.documentType === 'journal-article') filters.push('type:article');
  if (q.documentType === 'book') filters.push('type:book');

  if (filters.length > 0) params.set('filter', filters.join(','));

  if (q.sort === 'newest') params.set('sort', 'publication_date:desc');
  else if (q.sort === 'oldest') params.set('sort', 'publication_date:asc');
  else if (q.sort === 'citations') params.set('sort', 'cited_by_count:desc');

  const url = `https://api.openalex.org/works?${params.toString()}`;
  const { data, cached } = await fetchWithCache<{ meta?: { count?: number }; results?: any[] }>(url, 'json', {
    timeoutMs: 12000,
    ttlMs: 5 * 60 * 1000,
  });

  const items: Publication[] = (data.results ?? []).map((w: any) => {
    const doi = cleanDoi(w.doi || w.ids?.doi);
    const pmid = cleanPmid(w.ids?.pmid?.replace?.(/https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//, ''));
    const pmcid = cleanPmcid(w.ids?.pmcid);
    const openAlexId = cleanOpenAlexId(w.id);
    const abstract = reconstructInvertedAbstract(w.abstract_inverted_index);
    const oaStatus = normalizeOpenAccessStatus(w.open_access?.oa_status, w.open_access?.is_oa);
    const isOa = typeof w.open_access?.is_oa === 'boolean' ? w.open_access.is_oa : null;
    const pdfUrl = safeExternalUrl(w.best_oa_location?.pdf_url || w.open_access?.oa_url);
    const landingUrl = safeExternalUrl(w.primary_location?.landing_page_url || w.doi || w.id);
    const fullTextLocations: FullTextLocation[] = [];
    if (Array.isArray(w.locations)) {
      for (const loc of w.locations.slice(0, 6)) {
        const u = safeExternalUrl(loc.landing_page_url || loc.pdf_url);
        if (!u) continue;
        fullTextLocations.push({
          url: u,
          pdfUrl: safeExternalUrl(loc.pdf_url),
          source: 'openalex',
          hostType: loc.source?.type === 'repository' ? 'repository' : 'publisher',
          license: loc.license ?? undefined,
          version: loc.version ?? undefined,
          isOpenAccess: Boolean(loc.is_oa),
        });
      }
    }

    const authors: Author[] = (w.authorships ?? []).slice(0, 25).map((a: any) => ({
      name: a.author?.display_name ?? 'Unknown',
      orcid: cleanOrcid(a.author?.orcid),
      openAlexId: a.author?.id?.match?.(/(A\d+)/)?.[1],
      affiliations: (a.institutions ?? []).map((i: any) => i.display_name).filter(Boolean).slice(0, 3),
      isCorresponding: Boolean(a.is_corresponding),
    }));

    const topics = (w.topics ?? w.concepts ?? []).slice(0, 8).map((t: any) => ({
      name: t.display_name,
      score: typeof t.score === 'number' ? t.score : undefined,
      field: t.field?.display_name,
      domain: t.domain?.display_name,
      id: t.id,
      source: 'openalex' as const,
    }));

    const integrityFlags: IntegrityFlag[] = [];
    if (w.is_retracted === true) {
      integrityFlags.push({
        type: 'retracted',
        label: 'Retracted publication',
        source: 'openalex',
        detail: 'Flagged as retracted in OpenAlex metadata.',
      });
    }

    const citedBy = typeof w.cited_by_count === 'number' ? w.cited_by_count : null;
    const retrievedAt = nowIso();

    return makeBasePublication({
      source: 'openalex',
      title: w.display_name || w.title || 'Untitled work',
      abstract,
      authors,
      year: extractYear(w.publication_year),
      publishedDate: w.publication_date,
      journal: w.primary_location?.source?.display_name,
      volume: w.biblio?.volume ?? undefined,
      issue: w.biblio?.issue ?? undefined,
      pages:
        w.biblio?.first_page && w.biblio?.last_page
          ? `${w.biblio.first_page}-${w.biblio.last_page}`
          : w.biblio?.first_page ?? undefined,
      publisher: w.primary_location?.source?.host_organization_name,
      language: w.language ?? undefined,
      documentType: normalizeDocumentType(w.type),
      identifiers: { doi, pmid, pmcid, openAlexId },
      url: landingUrl,
      pdfUrl,
      isOpenAccess: isOa,
      openAccessStatus: oaStatus,
      license: w.best_oa_location?.license ?? undefined,
      citationCount: citedBy,
      citationCounts: citedBy !== null ? [{ provider: 'openalex', count: citedBy, retrievedAt }] : [],
      referenceCount: typeof w.referenced_works_count === 'number' ? w.referenced_works_count : Array.isArray(w.referenced_works) ? w.referenced_works.length : null,
      keywords: (w.keywords ?? []).map((k: any) => k.display_name).filter(Boolean).slice(0, 10),
      topics,
      fullTextLocations,
      integrityFlags,
      sourceUrls: { openalex: openAlexId ? `https://openalex.org/${openAlexId}` : landingUrl },
      provenance: [
        {
          provider: 'openalex',
          fields: ['title', 'abstract', 'authors', 'citations', 'topics', 'oa', 'integrity'],
          retrievedAt,
          url: openAlexId ? `https://openalex.org/${openAlexId}` : undefined,
        },
      ],
      retrievedAt,
    });
  });

  return { items, total: data.meta?.count, cached };
}

// ---------------------------------------------------------------------------
// 2. Europe PMC (+ helper for bioRxiv / medRxiv keyword bridge)
// ---------------------------------------------------------------------------
function mapEuropePmcItem(r: any, sourceId: LiteratureProviderId, bridgeNote?: string): Publication {
  const doi = cleanDoi(r.doi);
  const pmid = cleanPmid(r.pmid);
  const pmcid = cleanPmcid(r.pmcid);
  const retrievedAt = nowIso();
  const authors: Author[] = [];
  if (r.authorList?.author && Array.isArray(r.authorList.author)) {
    for (const a of r.authorList.author.slice(0, 25)) {
      const name = a.fullName || [a.firstName, a.lastName].filter(Boolean).join(' ');
      if (!name) continue;
      const aff = a.authorAffiliationDetailsList?.authorAffiliation?.map((af: any) => af.affiliation).filter(Boolean);
      authors.push({
        name,
        given: a.firstName,
        family: a.lastName,
        affiliations: aff?.slice(0, 2),
      });
    }
  } else if (typeof r.authorString === 'string') {
    for (const raw of r.authorString.split(',').slice(0, 25)) {
      const trimmed = raw.trim().replace(/\.$/, '');
      if (trimmed) authors.push({ name: trimmed });
    }
  }

  const fullTextLocations: FullTextLocation[] = [];
  const urls = r.fullTextUrlList?.fullTextUrl ?? [];
  for (const u of urls.slice(0, 6)) {
    const clean = safeExternalUrl(u.url);
    if (!clean) continue;
    fullTextLocations.push({
      url: clean,
      pdfUrl: u.documentStyle === 'pdf' ? clean : undefined,
      source: sourceId,
      hostType: u.site === 'Europe_PMC' ? 'repository' : 'publisher',
      isOpenAccess: u.availabilityCode === 'OA' || u.availability?.toLowerCase?.().includes('open'),
    });
  }

  const integrityFlags: IntegrityFlag[] = [];
  const pubTypes = (r.pubTypeList?.pubType ?? []).map((t: string) => t.toLowerCase());
  if (pubTypes.some((t: string) => t.includes('retracted publication') || t === 'retraction')) {
    integrityFlags.push({
      type: 'retracted',
      label: 'Retracted publication',
      source: sourceId,
      detail: 'Listed under Retracted Publication in Europe PMC.',
    });
  }
  if (pubTypes.some((t: string) => t.includes('expression of concern'))) {
    integrityFlags.push({
      type: 'expression-of-concern',
      label: 'Expression of concern',
      source: sourceId,
      detail: 'Listed with Expression of Concern in Europe PMC.',
    });
  }
  if (pubTypes.some((t: string) => t.includes('erratum') || t.includes('corrigend') || t.includes('correction'))) {
    integrityFlags.push({
      type: 'erratum',
      label: 'Published correction / erratum',
      source: sourceId,
    });
  }
  if (r.isRetracted === 'Y') {
    integrityFlags.push({
      type: 'retracted',
      label: 'Retracted publication',
      source: sourceId,
    });
  }

  const isOa = r.isOpenAccess === 'Y' ? true : r.isOpenAccess === 'N' ? false : null;
  const citedBy = typeof r.citedByCount === 'number' ? r.citedByCount : null;
  const landingUrl = pmcid
    ? `https://europepmc.org/article/PMC/${pmcid}`
    : pmid
      ? `https://europepmc.org/article/MED/${pmid}`
      : doi
        ? `https://doi.org/${doi}`
        : r.source === 'PPR' && r.id
          ? `https://europepmc.org/article/PPR/${r.id}`
          : undefined;

  const docType: DocumentType =
    sourceId === 'biorxiv' || sourceId === 'medrxiv' || r.source === 'PPR'
      ? 'preprint'
      : normalizeDocumentType(pubTypes.join(' '));

  return makeBasePublication({
    source: sourceId,
    title: r.title || 'Untitled',
    abstract: r.abstractText,
    authors,
    year: extractYear(r.pubYear),
    publishedDate: r.firstPublicationDate || r.pubYear,
    journal: r.journalTitle || r.journalInfo?.journal?.title || (r.bookOrReportDetails?.publisher ? r.bookOrReportDetails.publisher : r.publisher),
    volume: r.journalVolume || r.journalInfo?.volume,
    issue: r.issue || r.journalInfo?.issue,
    pages: r.pageInfo,
    publisher: r.publisher,
    documentType: docType,
    identifiers: { doi, pmid, pmcid },
    url: landingUrl,
    pdfUrl: fullTextLocations.find((l) => l.pdfUrl)?.pdfUrl,
    isOpenAccess: isOa,
    openAccessStatus: isOa ? (r.inEPMC === 'Y' ? 'green' : 'gold') : isOa === false ? 'closed' : 'unknown',
    citationCount: citedBy,
    citationCounts: citedBy !== null ? [{ provider: sourceId, count: citedBy, retrievedAt }] : [],
    keywords: Array.isArray(r.keywordList?.keyword) ? r.keywordList.keyword.slice(0, 10) : [],
    fullTextLocations,
    integrityFlags,
    sourceUrls: landingUrl ? { [sourceId]: landingUrl } : {},
    queryBridgeNote: bridgeNote,
    retrievedAt,
  });
}

async function searchEuropePmc(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 25);
  let term = q.query.trim();
  const doiQuery = cleanDoi(term);
  if (doiQuery) term = `DOI:"${doiQuery}"`;
  else if (q.field === 'title') term = `TITLE:"${term}"`;
  else if (q.field === 'author') term = `AUTH:"${term}"`;
  else if (q.field === 'journal') term = `JOURNAL:"${term}"`;

  const clauses = [`(${term})`];
  if (q.yearFrom || q.yearTo) {
    clauses.push(`PUB_YEAR:[${q.yearFrom ?? 1800} TO ${q.yearTo ?? 2100}]`);
  }
  if (q.openAccessOnly) clauses.push('OPEN_ACCESS:y');
  if (q.documentType === 'preprint') clauses.push('SRC:PPR');
  if (q.documentType === 'review') clauses.push('PUB_TYPE:"review"');

  const params = new URLSearchParams({
    query: clauses.join(' AND '),
    format: 'json',
    resultType: 'core',
    pageSize: String(limit),
    page: String(Math.max(1, q.page)),
  });
  if (q.sort === 'citations') params.set('sort', 'CITED desc');
  else if (q.sort === 'newest') params.set('sort', 'P_PDATE_D desc');
  else if (q.sort === 'oldest') params.set('sort', 'P_PDATE_D asc');

  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params.toString()}`;
  const { data, cached } = await fetchWithCache<any>(url, 'json', { timeoutMs: 12000 });
  const results = data.resultList?.result ?? [];
  return {
    items: results.map((r: any) => mapEuropePmcItem(r, 'europepmc')),
    total: data.hitCount,
    cached,
  };
}

// ---------------------------------------------------------------------------
// 3. PubMed (NCBI E-utilities)
// ---------------------------------------------------------------------------
async function searchPubMed(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 25);
  let term = q.query.trim();
  const doiQuery = cleanDoi(term);
  if (doiQuery) term = `"${doiQuery}"[AID]`;
  else if (q.field === 'title') term = `"${term}"[Title]`;
  else if (q.field === 'author') term = `${term}[Author]`;
  else if (q.field === 'journal') term = `"${term}"[Journal]`;

  if (q.yearFrom || q.yearTo) {
    term = `(${term}) AND ("${q.yearFrom ?? 1800}"[PDAT] : "${q.yearTo ?? 2100}"[PDAT])`;
  }
  if (q.documentType === 'review') term = `(${term}) AND review[Publication Type]`;
  if (q.documentType === 'clinical-trial') term = `(${term}) AND clinical trial[Publication Type]`;

  const apiKey = process.env.NCBI_API_KEY?.trim();
  const retstart = (Math.max(1, q.page) - 1) * limit;
  const searchParams = new URLSearchParams({
    db: 'pubmed',
    term,
    retmode: 'json',
    retmax: String(limit),
    retstart: String(retstart),
    sort: q.sort === 'newest' ? 'pub_date' : 'relevance',
  });
  if (apiKey) searchParams.set('api_key', apiKey);

  const esearchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${searchParams.toString()}`;
  const { data: esearchData, cached } = await fetchWithCache<any>(esearchUrl, 'json', {
    timeoutMs: 12000,
    minIntervalMs: apiKey ? 120 : 350,
  });

  const ids: string[] = esearchData?.esearchresult?.idlist ?? [];
  const total = parseInt(esearchData?.esearchresult?.count ?? '0', 10) || 0;
  if (ids.length === 0) return { items: [], total, cached };

  const fetchParams = new URLSearchParams({
    db: 'pubmed',
    id: ids.join(','),
    retmode: 'xml',
  });
  if (apiKey) fetchParams.set('api_key', apiKey);

  const efetchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?${fetchParams.toString()}`;
  const { data: xml } = await fetchWithCache<string>(efetchUrl, 'text', {
    timeoutMs: 14000,
    minIntervalMs: apiKey ? 120 : 350,
  });

  const articles = extractBlocks(xml, 'PubmedArticle');
  const retrievedAt = nowIso();
  const items: Publication[] = articles.map((block) => {
    const pmid = cleanPmid(extractFirstTag(block, 'PMID'));
    const title = extractFirstTag(block, 'ArticleTitle') ?? 'Untitled PubMed record';
    const abstractTexts = extractAllTags(block, 'AbstractText');
    const abstract = abstractTexts.length > 0 ? abstractTexts.join(' ') : undefined;
    const journal = extractFirstTag(block, 'Title') || extractFirstTag(block, 'ISOAbbreviation');
    const yearRaw =
      extractFirstTag(extractBlocks(block, 'PubDate')[0] ?? '', 'Year') ||
      extractFirstTag(extractBlocks(block, 'PubDate')[0] ?? '', 'MedlineDate');
    const year = extractYear(yearRaw);
    const volume = extractFirstTag(block, 'Volume');
    const issue = extractFirstTag(block, 'Issue');
    const pages = extractFirstTag(block, 'MedlinePgn');
    const doi = cleanDoi(extractTagWithAttr(block, 'ArticleId', 'IdType', 'doi'));
    const pmcid = cleanPmcid(extractTagWithAttr(block, 'ArticleId', 'IdType', 'pmc'));

    const authors: Author[] = extractBlocks(block, 'Author').slice(0, 25).map((ab) => {
      const last = extractFirstTag(ab, 'LastName') ?? '';
      const fore = extractFirstTag(ab, 'ForeName') ?? '';
      const collective = extractFirstTag(ab, 'CollectiveName');
      const aff = extractFirstTag(ab, 'Affiliation');
      return {
        name: collective || [fore, last].filter(Boolean).join(' ') || 'Unknown',
        given: fore || undefined,
        family: last || undefined,
        affiliations: aff ? [aff] : undefined,
      };
    });

    const pubTypes = extractAllTags(block, 'PublicationType').map((t) => t.toLowerCase());
    const keywords = extractAllTags(block, 'Keyword').slice(0, 10);
    const meshTerms = extractAllTags(block, 'DescriptorName').slice(0, 8);
    const integrityFlags: IntegrityFlag[] = [];
    if (pubTypes.some((t) => t.includes('retracted publication'))) {
      integrityFlags.push({
        type: 'retracted',
        label: 'Retracted publication',
        source: 'pubmed',
        detail: 'PubMed PublicationType: Retracted Publication',
      });
    }
    if (pubTypes.some((t) => t.includes('expression of concern'))) {
      integrityFlags.push({
        type: 'expression-of-concern',
        label: 'Expression of concern',
        source: 'pubmed',
      });
    }
    if (pubTypes.some((t) => t.includes('published erratum'))) {
      integrityFlags.push({
        type: 'erratum',
        label: 'Published erratum',
        source: 'pubmed',
      });
    }

    const landingUrl = pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : undefined;
    return makeBasePublication({
      source: 'pubmed',
      title,
      abstract,
      authors,
      year,
      journal,
      volume,
      issue,
      pages,
      documentType: normalizeDocumentType(pubTypes.join(' ')),
      identifiers: { pmid, doi, pmcid },
      url: landingUrl,
      isOpenAccess: pmcid ? true : null,
      openAccessStatus: pmcid ? 'green' : 'unknown',
      keywords: Array.from(new Set([...keywords, ...meshTerms])).slice(0, 12),
      topics: meshTerms.slice(0, 6).map((m) => ({ name: m, source: 'pubmed' as const })),
      integrityFlags,
      sourceUrls: landingUrl ? { pubmed: landingUrl } : {},
      retrievedAt,
    });
  });

  return { items, total, cached };
}

// ---------------------------------------------------------------------------
// 4. Crossref
// ---------------------------------------------------------------------------
async function searchCrossref(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 25);
  const offset = (Math.max(1, q.page) - 1) * limit;
  const doiQuery = cleanDoi(q.query);

  if (doiQuery) {
    const url = `https://api.crossref.org/works/${encodeURIComponent(doiQuery)}?mailto=${encodeURIComponent(getContactEmail())}`;
    const { data, cached } = await fetchWithCache<{ message?: any }>(url, 'json', { timeoutMs: 12000 });
    if (!data.message) return { items: [], total: 0, cached };
    return { items: [mapCrossrefItem(data.message)], total: 1, cached };
  }

  const params = new URLSearchParams({
    rows: String(limit),
    offset: String(offset),
    mailto: getContactEmail(),
  });
  if (q.field === 'title') params.set('query.title', q.query);
  else if (q.field === 'author') params.set('query.author', q.query);
  else if (q.field === 'journal') params.set('query.container-title', q.query);
  else params.set('query.bibliographic', q.query);

  const filters: string[] = [];
  if (q.yearFrom) filters.push(`from-pub-date:${q.yearFrom}`);
  if (q.yearTo) filters.push(`until-pub-date:${q.yearTo}`);
  if (q.documentType === 'preprint') filters.push('type:posted-content');
  if (q.documentType === 'journal-article') filters.push('type:journal-article');
  if (q.documentType === 'book-chapter') filters.push('type:book-chapter');
  if (q.documentType === 'conference-paper') filters.push('type:proceedings-article');
  if (filters.length > 0) params.set('filter', filters.join(','));

  if (q.sort === 'citations') params.set('sort', 'is-referenced-by-count');
  else if (q.sort === 'newest') {
    params.set('sort', 'published');
    params.set('order', 'desc');
  } else if (q.sort === 'oldest') {
    params.set('sort', 'published');
    params.set('order', 'asc');
  }

  const url = `https://api.crossref.org/works?${params.toString()}`;
  const { data, cached } = await fetchWithCache<{ message?: { 'total-results'?: number; items?: any[] } }>(url, 'json', {
    timeoutMs: 12000,
  });

  const items = (data.message?.items ?? []).map(mapCrossrefItem);
  return { items, total: data.message?.['total-results'], cached };
}

export function mapCrossrefItem(w: any): Publication {
  const retrievedAt = nowIso();
  const doi = cleanDoi(w.DOI);
  const title = Array.isArray(w.title) ? w.title[0] : w.title || 'Untitled Crossref work';
  const dateParts = w.published?.['date-parts']?.[0] || w['published-print']?.['date-parts']?.[0] || w['published-online']?.['date-parts']?.[0] || w.created?.['date-parts']?.[0];
  const year = extractYear(dateParts?.[0]);
  const publishedDate = Array.isArray(dateParts) ? dateParts.map((n: number, i: number) => (i > 0 ? String(n).padStart(2, '0') : String(n))).join('-') : undefined;
  const journal = Array.isArray(w['container-title']) ? w['container-title'][0] : w['container-title'];
  const authors: Author[] = (w.author ?? []).slice(0, 25).map((a: any) => ({
    name: a.name || [a.given, a.family].filter(Boolean).join(' ') || 'Unknown',
    given: a.given,
    family: a.family,
    orcid: cleanOrcid(a.ORCID),
    affiliations: (a.affiliation ?? []).map((af: any) => af.name).filter(Boolean).slice(0, 2),
  }));

  const integrityFlags: IntegrityFlag[] = [];
  if (Array.isArray(w['update-to'])) {
    for (const upd of w['update-to']) {
      const label = String(upd.label || upd.type || '').toLowerCase();
      if (label.includes('retract')) {
        integrityFlags.push({
          type: 'retracted',
          label: 'Retraction notice (Crossref)',
          source: 'crossref',
          detail: upd.label,
          referenceDoi: cleanDoi(upd.DOI),
        });
      } else if (label.includes('concern')) {
        integrityFlags.push({
          type: 'expression-of-concern',
          label: 'Expression of concern',
          source: 'crossref',
          detail: upd.label,
          referenceDoi: cleanDoi(upd.DOI),
        });
      } else if (label.includes('corrigend') || label.includes('erratum') || label.includes('correction')) {
        integrityFlags.push({
          type: 'correction',
          label: upd.label || 'Correction notice',
          source: 'crossref',
          referenceDoi: cleanDoi(upd.DOI),
        });
      }
    }
  }
  if (w.relation?.['is-retracted-by'] || w['updated-by']) {
    const updatedBy = Array.isArray(w['updated-by']) ? w['updated-by'] : [];
    for (const u of updatedBy) {
      const label = String(u.label || u.type || '').toLowerCase();
      if (label.includes('retract')) {
        integrityFlags.push({
          type: 'retracted',
          label: 'Retracted (Crossref update-by)',
          source: 'crossref',
          referenceDoi: cleanDoi(u.DOI),
        });
      } else if (label.includes('erratum') || label.includes('correction')) {
        integrityFlags.push({
          type: 'correction',
          label: u.label || 'Updated by correction',
          source: 'crossref',
          referenceDoi: cleanDoi(u.DOI),
        });
      }
    }
  }

  const citedBy = typeof w['is-referenced-by-count'] === 'number' ? w['is-referenced-by-count'] : null;
  const landingUrl = safeExternalUrl(w.URL || (doi ? `https://doi.org/${doi}` : undefined));
  const license = Array.isArray(w.license) ? w.license[0]?.URL : undefined;
  const isOa = license?.includes('creativecommons.org') ? true : null;

  return makeBasePublication({
    source: 'crossref',
    title,
    abstract: w.abstract,
    authors,
    year,
    publishedDate,
    journal,
    volume: w.volume,
    issue: w.issue,
    pages: w.page,
    publisher: w.publisher,
    documentType: normalizeDocumentType(w.type),
    identifiers: { doi },
    url: landingUrl,
    isOpenAccess: isOa,
    openAccessStatus: isOa ? 'hybrid' : 'unknown',
    license,
    citationCount: citedBy,
    citationCounts: citedBy !== null ? [{ provider: 'crossref', count: citedBy, retrievedAt }] : [],
    referenceCount: typeof w['references-count'] === 'number' ? w['references-count'] : null,
    keywords: Array.isArray(w.subject) ? w.subject.slice(0, 10) : [],
    funders: (w.funder ?? []).slice(0, 6).map((f: any) => ({
      name: f.name,
      doi: cleanDoi(f.DOI),
      awardIds: Array.isArray(f.award) ? f.award.slice(0, 4) : [],
      source: 'crossref' as const,
    })),
    integrityFlags,
    sourceUrls: landingUrl ? { crossref: landingUrl } : {},
    retrievedAt,
  });
}

// ---------------------------------------------------------------------------
// 5. arXiv
// ---------------------------------------------------------------------------
async function searchArxiv(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 25);
  const start = (Math.max(1, q.page) - 1) * limit;
  const safeQ = q.query.replace(/["]/g, '').trim();
  let prefix = 'all';
  if (q.field === 'title') prefix = 'ti';
  else if (q.field === 'author') prefix = 'au';
  else if (q.field === 'keyword') prefix = 'all';

  const tokens = safeQ.split(/\s+/).filter(Boolean);
  const searchQuery =
    q.field === 'author' || tokens.length <= 1
      ? `${prefix}:"${safeQ}"`
      : tokens.map((t) => `${prefix}:${t}`).join(' AND ');
  const params = new URLSearchParams({
    search_query: searchQuery,
    start: String(start),
    max_results: String(limit),
    sortBy: q.sort === 'newest' ? 'submittedDate' : 'relevance',
    sortOrder: 'descending',
  });

  const url = `https://export.arxiv.org/api/query?${params.toString()}`;
  const { data: xml, cached } = await fetchWithCache<string>(url, 'text', {
    timeoutMs: 14000,
    minIntervalMs: 800,
  });

  const totalRaw = extractFirstTag(xml, 'opensearch:totalResults');
  const total = totalRaw ? parseInt(totalRaw, 10) : undefined;
  const entries = extractBlocks(xml, 'entry');
  const retrievedAt = nowIso();

  const items: Publication[] = entries.map((entry) => {
    const rawId = extractFirstTag(entry, 'id') ?? '';
    const arxivId = cleanArxivId(rawId);
    const title = extractFirstTag(entry, 'title') ?? 'Untitled arXiv preprint';
    const abstract = extractFirstTag(entry, 'summary');
    const published = extractFirstTag(entry, 'published');
    const year = extractYear(published);
    const doi = cleanDoi(extractFirstTag(entry, 'arxiv:doi'));
    const journalRef = extractFirstTag(entry, 'arxiv:journal_ref');
    const authors: Author[] = extractBlocks(entry, 'author').slice(0, 25).map((ab) => ({
      name: extractFirstTag(ab, 'name') ?? 'Unknown',
    }));
    const categories = extractAttrValues(entry, 'category', 'term').slice(0, 6);
    const pdfUrl = arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : undefined;
    const landingUrl = arxivId ? `https://arxiv.org/abs/${arxivId}` : safeExternalUrl(rawId);

    return makeBasePublication({
      source: 'arxiv',
      title,
      abstract,
      authors,
      year,
      publishedDate: published?.slice(0, 10),
      journal: journalRef || 'arXiv preprint',
      documentType: 'preprint',
      identifiers: { arxivId, doi },
      url: landingUrl,
      pdfUrl,
      isOpenAccess: true,
      openAccessStatus: 'green',
      keywords: categories,
      topics: categories.map((c) => ({ name: c, source: 'arxiv' as const })),
      fullTextLocations: landingUrl
        ? [{ url: landingUrl, pdfUrl, source: 'arxiv', hostType: 'preprint', isOpenAccess: true }]
        : [],
      sourceUrls: landingUrl ? { arxiv: landingUrl } : {},
      retrievedAt,
    });
  });

  // Apply local year filter since arXiv query syntax handles dates clumsily
  const filtered = items.filter((p) => {
    if (q.yearFrom && p.year && p.year < q.yearFrom) return false;
    if (q.yearTo && p.year && p.year > q.yearTo) return false;
    return true;
  });

  return { items: filtered, total, cached };
}

// ---------------------------------------------------------------------------
// 6 & 7. bioRxiv & medRxiv (native API for DOI/date; Europe PMC PPR bridge for keywords)
// ---------------------------------------------------------------------------
async function searchBiorxivFamily(
  server: 'biorxiv' | 'medrxiv',
  q: SearchQuery
): Promise<{ items: Publication[]; total?: number; cached: boolean; note?: string }> {
  const doi = cleanDoi(q.query);
  if (doi) {
    const url = `https://api.biorxiv.org/details/${server}/${encodeURIComponent(doi)}/na/json`;
    const { data, cached } = await fetchWithCache<any>(url, 'json', { timeoutMs: 12000 });
    const list = Array.isArray(data?.collection) ? data.collection : [];
    const items = list.map((r: any) =>
      makeBasePublication({
        source: server,
        title: r.title || 'Untitled preprint',
        abstract: r.abstract,
        authors: String(r.authors ?? '')
          .split(';')
          .map((n) => ({ name: n.trim() }))
          .filter((a) => a.name),
        year: extractYear(r.date),
        publishedDate: r.date,
        journal: server === 'biorxiv' ? 'bioRxiv' : 'medRxiv',
        documentType: 'preprint',
        identifiers: { doi: cleanDoi(r.doi) },
        url: r.doi ? `https://doi.org/${r.doi}` : undefined,
        pdfUrl: r.doi ? `https://www.${server}.org/content/${r.doi}v${r.version || 1}.full.pdf` : undefined,
        isOpenAccess: true,
        openAccessStatus: 'green',
        license: r.license,
        keywords: r.category ? [r.category] : [],
      })
    );
    return { items, total: items.length, cached, note: 'Retrieved directly from native API by DOI.' };
  }

  // Native bioRxiv/medRxiv APIs do not provide keyword search; transparently bridge via Europe PMC PPR index
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 20);
  const publisherClause = server === 'biorxiv' ? 'PUBLISHER:"bioRxiv"' : 'PUBLISHER:"medRxiv"';
  const clauses = ['SRC:PPR', publisherClause, `(${q.query.trim()})`];
  if (q.yearFrom || q.yearTo) {
    clauses.push(`PUB_YEAR:[${q.yearFrom ?? 2013} TO ${q.yearTo ?? 2100}]`);
  }
  const params = new URLSearchParams({
    query: clauses.join(' AND '),
    format: 'json',
    resultType: 'core',
    pageSize: String(limit),
    page: String(Math.max(1, q.page)),
  });
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params.toString()}`;
  const { data, cached } = await fetchWithCache<any>(url, 'json', { timeoutMs: 12000 });
  const results = data.resultList?.result ?? [];
  const note = `Keyword search bridged via Europe PMC (${server} preprint subset); native api.biorxiv.org supports DOI/date ranges only.`;
  return {
    items: results.map((r: any) => mapEuropePmcItem(r, server, note)),
    total: data.hitCount,
    cached,
    note,
  };
}

// ---------------------------------------------------------------------------
// 8. OpenAIRE
// ---------------------------------------------------------------------------
async function searchOpenAire(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 20);
  const params = new URLSearchParams({
    format: 'json',
    size: String(limit),
    page: String(Math.max(1, q.page)),
  });
  const doi = cleanDoi(q.query);
  if (doi) params.set('doi', doi);
  else if (q.field === 'title') params.set('title', q.query);
  else if (q.field === 'author') params.set('author', q.query);
  else params.set('keywords', q.query);

  if (q.yearFrom) params.set('fromDateAccepted', `${q.yearFrom}-01-01`);
  if (q.yearTo) params.set('toDateAccepted', `${q.yearTo}-12-31`);
  if (q.openAccessOnly) params.set('OA', 'true');

  const url = `https://api.openaire.eu/search/publications?${params.toString()}`;
  const { data, cached } = await fetchWithCache<any>(url, 'json', { timeoutMs: 13000 });
  const resultsRaw = data?.response?.results?.result;
  const results = Array.isArray(resultsRaw) ? resultsRaw : resultsRaw ? [resultsRaw] : [];
  const total = data?.response?.header?.total?.$ ?? undefined;
  const retrievedAt = nowIso();

  const items: Publication[] = results.map((item: any) => {
    const oaf = item?.metadata?.['oaf:entity']?.['oaf:result'] ?? {};
    const rawTitle = Array.isArray(oaf.title) ? oaf.title[0]?.$ : oaf.title?.$;
    const rawDesc = Array.isArray(oaf.description) ? oaf.description[0]?.$ : oaf.description?.$;
    const dateStr = oaf.dateofacceptance?.$;
    const year = extractYear(dateStr);
    const pids = Array.isArray(oaf.pid) ? oaf.pid : oaf.pid ? [oaf.pid] : [];
    const doiPid = pids.find((p: any) => String(p?.['@classid'] ?? '').toLowerCase() === 'doi');
    const pmidPid = pids.find((p: any) => String(p?.['@classid'] ?? '').toLowerCase() === 'pmid');
    const doiVal = cleanDoi(doiPid?.$);
    const pmidVal = cleanPmid(pmidPid?.$);
    const creatorsRaw = Array.isArray(oaf.creator) ? oaf.creator : oaf.creator ? [oaf.creator] : [];
    const authors: Author[] = creatorsRaw.slice(0, 20).map((c: any) => ({
      name: typeof c === 'string' ? c : c?.$ ?? 'Unknown',
    }));
    const accessRight = String(oaf.bestaccessright?.['@classname'] ?? '').toLowerCase();
    const isOa = accessRight.includes('open') ? true : accessRight.includes('closed') ? false : null;
    const journal = oaf.journal?.$;
    const publisher = oaf.publisher?.$;
    const openAireId = item?.header?.['dri:objIdentifier']?.$;
    const instances = Array.isArray(oaf.children?.instance)
      ? oaf.children.instance
      : oaf.children?.instance
        ? [oaf.children.instance]
        : [];
    let bestUrl: string | undefined;
    for (const inst of instances) {
      const wr = Array.isArray(inst.webresource) ? inst.webresource[0] : inst.webresource;
      const u = safeExternalUrl(wr?.url?.$);
      if (u) {
        bestUrl = u;
        break;
      }
    }
    const landingUrl = bestUrl || (doiVal ? `https://doi.org/${doiVal}` : undefined);

    return makeBasePublication({
      source: 'openaire',
      title: rawTitle || 'Untitled OpenAIRE record',
      abstract: rawDesc,
      authors,
      year,
      publishedDate: dateStr,
      journal,
      publisher,
      documentType: normalizeDocumentType(oaf.resulttype?.['@classname'] || oaf.resourcetype?.['@classname']),
      identifiers: { doi: doiVal, pmid: pmidVal, openAireId },
      url: landingUrl,
      isOpenAccess: isOa,
      openAccessStatus: isOa ? 'green' : isOa === false ? 'closed' : 'unknown',
      sourceUrls: landingUrl ? { openaire: landingUrl } : {},
      retrievedAt,
    });
  });

  return { items, total: typeof total === 'number' ? total : undefined, cached };
}

// ---------------------------------------------------------------------------
// 9. DOAJ
// ---------------------------------------------------------------------------
async function searchDoaj(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 25);
  const doi = cleanDoi(q.query);
  let queryExpr = q.query.trim();
  if (doi) queryExpr = `doi:"${doi}"`;
  else if (q.field === 'title') queryExpr = `bibjson.title:"${queryExpr}"`;
  else if (q.field === 'author') queryExpr = `bibjson.author.name:"${queryExpr}"`;
  else if (q.field === 'journal') queryExpr = `bibjson.journal.title:"${queryExpr}"`;

  const params = new URLSearchParams({
    page: String(Math.max(1, q.page)),
    pageSize: String(limit),
  });
  const url = `https://doaj.org/api/search/articles/${encodeURIComponent(queryExpr)}?${params.toString()}`;
  const { data, cached } = await fetchWithCache<{ total?: number; results?: any[] }>(url, 'json', {
    timeoutMs: 12000,
    minIntervalMs: 500,
  });

  const retrievedAt = nowIso();
  const items: Publication[] = (data.results ?? []).map((r: any) => {
    const b = r.bibjson ?? {};
    const ids = Array.isArray(b.identifier) ? b.identifier : [];
    const doiObj = ids.find((i: any) => String(i.type).toLowerCase() === 'doi');
    const doiVal = cleanDoi(doiObj?.id);
    const links = Array.isArray(b.link) ? b.link : [];
    const fullTextUrl = safeExternalUrl(links.find((l: any) => l.type === 'fulltext')?.url || links[0]?.url);
    const authors: Author[] = (b.author ?? []).slice(0, 20).map((a: any) => ({
      name: a.name ?? 'Unknown',
      affiliations: a.affiliation ? [a.affiliation] : undefined,
    }));
    const year = extractYear(b.year);
    const license = Array.isArray(b.journal?.license) ? b.journal.license[0]?.type : undefined;

    return makeBasePublication({
      source: 'doaj',
      title: b.title || 'Untitled DOAJ article',
      abstract: b.abstract,
      authors,
      year,
      journal: b.journal?.title,
      volume: b.journal?.volume,
      issue: b.journal?.number,
      pages: b.start_page && b.end_page ? `${b.start_page}-${b.end_page}` : b.start_page,
      publisher: b.journal?.publisher,
      documentType: 'journal-article',
      identifiers: { doi: doiVal, doajId: r.id },
      url: fullTextUrl || (doiVal ? `https://doi.org/${doiVal}` : undefined),
      isOpenAccess: true,
      openAccessStatus: 'gold',
      license,
      keywords: Array.isArray(b.keywords) ? b.keywords.slice(0, 10) : [],
      fullTextLocations: fullTextUrl
        ? [{ url: fullTextUrl, source: 'doaj', hostType: 'publisher', license, isOpenAccess: true }]
        : [],
      sourceUrls: fullTextUrl ? { doaj: fullTextUrl } : {},
      retrievedAt,
    });
  });

  const filtered = items.filter((p) => {
    if (q.yearFrom && p.year && p.year < q.yearFrom) return false;
    if (q.yearTo && p.year && p.year > q.yearTo) return false;
    return true;
  });

  return { items: filtered, total: data.total, cached };
}

// ---------------------------------------------------------------------------
// 10. HAL Open Archive
// ---------------------------------------------------------------------------
async function searchHal(q: SearchQuery): Promise<{ items: Publication[]; total?: number; cached: boolean }> {
  const limit = Math.min(Math.max(q.perProviderLimit, 1), 25);
  const start = (Math.max(1, q.page) - 1) * limit;
  const escaped = q.query.replace(/[:"()]/g, ' ').trim();
  let solrQuery = escaped;
  const doi = cleanDoi(q.query);
  if (doi) solrQuery = `doiId_s:"${doi}"`;
  else if (q.field === 'title') solrQuery = `title_t:(${escaped})`;
  else if (q.field === 'author') solrQuery = `authFullName_t:(${escaped})`;
  else if (q.field === 'journal') solrQuery = `journalTitle_t:(${escaped})`;

  const params = new URLSearchParams({
    q: solrQuery,
    wt: 'json',
    rows: String(limit),
    start: String(start),
    fl: 'docid,halId_s,title_s,abstract_s,authFullName_s,publicationDateY_i,publicationDate_s,journalTitle_s,doiId_s,docType_s,uri_s,fileMain_s,keyword_s,openAccess_bool,language_s',
  });
  if (q.yearFrom || q.yearTo) {
    params.set('fq', `publicationDateY_i:[${q.yearFrom ?? 1800} TO ${q.yearTo ?? 2100}]`);
  }
  if (q.openAccessOnly) {
    params.append('fq', 'openAccess_bool:true');
  }

  const url = `https://api.archives-ouvertes.fr/search/?${params.toString()}`;
  const { data, cached } = await fetchWithCache<any>(url, 'json', { timeoutMs: 12000 });
  const docs = data?.response?.docs ?? [];
  const total = data?.response?.numFound;
  const retrievedAt = nowIso();

  const items: Publication[] = docs.map((d: any) => {
    const title = Array.isArray(d.title_s) ? d.title_s[0] : d.title_s || 'Untitled HAL document';
    const abstract = Array.isArray(d.abstract_s) ? d.abstract_s[0] : d.abstract_s;
    const authors: Author[] = (Array.isArray(d.authFullName_s) ? d.authFullName_s : []).slice(0, 20).map((name: string) => ({ name }));
    const isOa = typeof d.openAccess_bool === 'boolean' ? d.openAccess_bool : Boolean(d.fileMain_s);
    const pdfUrl = safeExternalUrl(d.fileMain_s);
    const landingUrl = safeExternalUrl(d.uri_s);
    return makeBasePublication({
      source: 'hal',
      title,
      abstract,
      authors,
      year: extractYear(d.publicationDateY_i),
      publishedDate: d.publicationDate_s,
      journal: d.journalTitle_s,
      language: Array.isArray(d.language_s) ? d.language_s[0] : d.language_s,
      documentType: normalizeDocumentType(d.docType_s),
      identifiers: { doi: cleanDoi(d.doiId_s), halId: d.halId_s },
      url: landingUrl,
      pdfUrl,
      isOpenAccess: isOa,
      openAccessStatus: isOa ? 'green' : 'unknown',
      keywords: Array.isArray(d.keyword_s) ? d.keyword_s.slice(0, 10) : [],
      fullTextLocations: pdfUrl
        ? [{ url: landingUrl || pdfUrl, pdfUrl, source: 'hal', hostType: 'repository', isOpenAccess: true }]
        : [],
      sourceUrls: landingUrl ? { hal: landingUrl } : {},
      retrievedAt,
    });
  });

  return { items, total, cached };
}

// ---------------------------------------------------------------------------
// Federated Orchestrator
// ---------------------------------------------------------------------------
async function executeProvider(
  provider: LiteratureProviderId,
  q: SearchQuery
): Promise<{ status: ProviderSearchStatus; items: Publication[] }> {
  const started = Date.now();
  try {
    let result: { items: Publication[]; total?: number; cached: boolean; note?: string };
    switch (provider) {
      case 'openalex':
        result = await searchOpenAlex(q);
        break;
      case 'europepmc':
        result = await searchEuropePmc(q);
        break;
      case 'pubmed':
        result = await searchPubMed(q);
        break;
      case 'crossref':
        result = await searchCrossref(q);
        break;
      case 'arxiv':
        result = await searchArxiv(q);
        break;
      case 'biorxiv':
        result = await searchBiorxivFamily('biorxiv', q);
        break;
      case 'medrxiv':
        result = await searchBiorxivFamily('medrxiv', q);
        break;
      case 'openaire':
        result = await searchOpenAire(q);
        break;
      case 'doaj':
        result = await searchDoaj(q);
        break;
      case 'hal':
        result = await searchHal(q);
        break;
      default:
        return {
          status: { provider, status: 'skipped', count: 0, durationMs: 0, note: 'Unknown provider' },
          items: [],
        };
    }

    return {
      status: {
        provider,
        status: 'ok',
        count: result.items.length,
        totalEstimated: result.total,
        durationMs: Date.now() - started,
        cached: result.cached,
        note: result.note,
      },
      items: result.items,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const cleanMsg =
      rawMsg.includes('HTTP 429')
        ? provider === 'openalex'
          ? 'Shared-IP daily budget exceeded (add optional OPENALEX_API_KEY in server secrets).'
          : 'Rate limited by upstream provider — retry shortly.'
        : rawMsg.replace(/\{[\s\S]*\}/, '').trim() || rawMsg.slice(0, 120);
    return {
      status: {
        provider,
        status: 'error',
        count: 0,
        durationMs: Date.now() - started,
        error: cleanMsg,
      },
      items: [],
    };
  }
}

export async function runFederatedLiteratureSearch(q: SearchQuery) {
  const uniqueProviders = Array.from(new Set(q.providers));
  const settled = await Promise.all(uniqueProviders.map((p) => executeProvider(p, q)));

  const rawItems: Publication[] = [];
  const providerStatuses: ProviderSearchStatus[] = [];
  for (const s of settled) {
    providerStatuses.push(s.status);
    rawItems.push(...s.items);
  }

  const { merged, duplicatesRemoved } = deduplicatePublications(rawItems);

  // Post-filter uniformly so providers with weaker native filters stay accurate
  let filtered = merged.filter((p) => {
    if (q.openAccessOnly && p.isOpenAccess === false) return false;
    if (q.yearFrom && p.year && p.year < q.yearFrom) return false;
    if (q.yearTo && p.year && p.year > q.yearTo) return false;
    if (q.documentType && q.documentType !== 'all' && p.documentType !== q.documentType) return false;
    return true;
  });

  // Score and sort
  filtered = filtered.map((p) => ({
    ...p,
    relevanceScore: scoreRelevance(p, q.query),
  }));

  if (q.sort === 'citations') {
    filtered.sort((a, b) => (b.citationCount ?? -1) - (a.citationCount ?? -1));
  } else if (q.sort === 'newest') {
    filtered.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  } else if (q.sort === 'oldest') {
    filtered.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  } else {
    filtered.sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
  }

  return {
    query: q,
    results: filtered,
    totalMerged: filtered.length,
    totalRaw: rawItems.length,
    duplicatesRemoved,
    providerStatuses,
    executedAt: nowIso(),
  };
}
