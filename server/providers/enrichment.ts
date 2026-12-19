import {
  EnrichmentProviderId,
  FullTextLocation,
  ICiteMetrics,
  IntegrityFlag,
  Publication,
  ReferenceItem,
} from '../../src/types/research';
import {
  cleanDoi,
  cleanOpenAlexId,
  cleanPmid,
  cleanScholarlyText,
  extractYear,
  normalizeOpenAccessStatus,
  reconstructInvertedAbstract,
  safeExternalUrl,
} from '../../src/lib/normalize';
import { fetchWithCache, getContactEmail } from '../http';
import { mapCrossrefItem } from './literature';

interface EnrichmentResultItem {
  provider: EnrichmentProviderId;
  status: 'ok' | 'error' | 'skipped';
  durationMs: number;
  note?: string;
  error?: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function enrichPublicationMultiSource(pub: Publication): Promise<{
  publication: Publication;
  providerStatuses: EnrichmentResultItem[];
}> {
  const updated: Publication = {
    ...pub,
    authors: [...pub.authors],
    identifiers: { ...pub.identifiers },
    citationCounts: [...pub.citationCounts],
    fullTextLocations: [...pub.fullTextLocations],
    funders: [...pub.funders],
    integrityFlags: [...pub.integrityFlags],
    topics: [...pub.topics],
    keywords: [...pub.keywords],
    provenance: [...pub.provenance],
    conflicts: [...pub.conflicts],
    enrichmentProviders: [...(pub.enrichmentProviders ?? [])],
    references: [...(pub.references ?? [])],
    citingPapers: [...(pub.citingPapers ?? [])],
    relatedPapers: [...(pub.relatedPapers ?? [])],
  };

  const doi = cleanDoi(updated.identifiers.doi);
  const pmid = cleanPmid(updated.identifiers.pmid);
  const openAlexId = cleanOpenAlexId(updated.identifiers.openAlexId);
  const statuses: EnrichmentResultItem[] = [];

  const tasks: Array<Promise<void>> = [];

  // Helper to push citation count safely and record conflict if diverging meaningfully
  const addCitationMetric = (provider: EnrichmentProviderId, count: number, note?: string) => {
    const existingIdx = updated.citationCounts.findIndex((c) => c.provider === provider);
    const rec = { provider, count, retrievedAt: nowIso(), note };
    if (existingIdx >= 0) updated.citationCounts[existingIdx] = rec;
    else updated.citationCounts.push(rec);
    if (updated.citationCount === null || count > updated.citationCount) {
      updated.citationCount = count;
    }
  };

  const addFullText = (loc: FullTextLocation) => {
    const key = loc.pdfUrl || loc.url;
    if (!key) return;
    if (!updated.fullTextLocations.some((l) => (l.pdfUrl || l.url) === key)) {
      updated.fullTextLocations.push(loc);
    }
    if (!updated.pdfUrl && loc.pdfUrl) updated.pdfUrl = loc.pdfUrl;
  };

  const addProvenance = (provider: EnrichmentProviderId, fields: string[], url?: string) => {
    updated.provenance.push({ provider, fields, retrievedAt: nowIso(), url });
    if (!updated.enrichmentProviders!.includes(provider)) {
      updated.enrichmentProviders!.push(provider);
    }
  };

  // 1. OpenAlex enrichment (topics, related works, references, citations, OA, retraction)
  if (openAlexId || doi || pmid) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const target = openAlexId
            ? `https://api.openalex.org/works/${openAlexId}`
            : doi
              ? `https://api.openalex.org/works/https://doi.org/${doi}`
              : `https://api.openalex.org/works/pmid:${pmid}`;
          const oaKey = process.env.OPENALEX_API_KEY?.trim();
          const keyParam = oaKey ? `&api_key=${encodeURIComponent(oaKey)}` : '';
          const { data } = await fetchWithCache<any>(`${target}?mailto=${encodeURIComponent(getContactEmail())}${keyParam}`, 'json', {
            timeoutMs: 11000,
          });
          if (!data || !data.id) throw new Error('Work not found in OpenAlex');
          const oaId = cleanOpenAlexId(data.id);
          if (oaId) updated.identifiers.openAlexId = oaId;
          if (!updated.identifiers.doi && data.doi) updated.identifiers.doi = cleanDoi(data.doi);
          if (!updated.identifiers.pmid && data.ids?.pmid) {
            updated.identifiers.pmid = cleanPmid(String(data.ids.pmid).replace(/https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//, ''));
          }
          if (!updated.abstract && data.abstract_inverted_index) {
            updated.abstract = reconstructInvertedAbstract(data.abstract_inverted_index);
          }
          if (typeof data.cited_by_count === 'number') {
            addCitationMetric('openalex', data.cited_by_count);
          }
          if (typeof data.referenced_works_count === 'number') {
            updated.referenceCount = Math.max(updated.referenceCount ?? 0, data.referenced_works_count);
          }
          if (data.is_retracted === true && !updated.integrityFlags.some((f) => f.source === 'openalex' && f.type === 'retracted')) {
            updated.integrityFlags.push({
              type: 'retracted',
              label: 'Retracted publication',
              source: 'openalex',
              detail: 'Flagged as retracted in OpenAlex.',
            });
          }
          if (typeof data.open_access?.is_oa === 'boolean') {
            if (updated.isOpenAccess === null) updated.isOpenAccess = data.open_access.is_oa;
            if (updated.openAccessStatus === 'unknown') {
              updated.openAccessStatus = normalizeOpenAccessStatus(data.open_access.oa_status, data.open_access.is_oa);
            }
          }
          for (const t of (data.topics ?? data.concepts ?? []).slice(0, 8)) {
            if (t.display_name && !updated.topics.some((et) => et.name.toLowerCase() === t.display_name.toLowerCase())) {
              updated.topics.push({
                name: t.display_name,
                score: t.score,
                field: t.field?.display_name,
                domain: t.domain?.display_name,
                id: t.id,
                source: 'openalex',
              });
            }
          }
          if (Array.isArray(data.locations)) {
            for (const loc of data.locations.slice(0, 5)) {
              const u = safeExternalUrl(loc.landing_page_url || loc.pdf_url);
              if (u) {
                addFullText({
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
          }
          if (Array.isArray(data.grants)) {
            for (const g of data.grants.slice(0, 5)) {
              if (g.funder_display_name && !updated.funders.some((ef) => ef.name === g.funder_display_name)) {
                updated.funders.push({
                  name: g.funder_display_name,
                  awardIds: g.award_id ? [String(g.award_id)] : [],
                  source: 'openalex',
                });
              }
            }
          }

          // Fetch up to 8 related works metadata if IDs exist
          if (Array.isArray(data.related_works) && data.related_works.length > 0 && updated.relatedPapers!.length === 0) {
            const relIds = data.related_works
              .slice(0, 8)
              .map((r: string) => cleanOpenAlexId(r))
              .filter(Boolean)
              .join('|');
            if (relIds) {
              try {
                const { data: relData } = await fetchWithCache<{ results?: any[] }>(
                  `https://api.openalex.org/works?filter=openalex:${encodeURIComponent(relIds)}&per-page=8&select=id,doi,display_name,publication_year,cited_by_count,primary_location,authorships&mailto=${encodeURIComponent(getContactEmail())}`,
                  'json',
                  { timeoutMs: 9000 }
                );
                for (const rw of relData.results ?? []) {
                  updated.relatedPapers!.push({
                    openAlexId: cleanOpenAlexId(rw.id),
                    doi: cleanDoi(rw.doi),
                    title: rw.display_name,
                    year: extractYear(rw.publication_year),
                    journal: rw.primary_location?.source?.display_name,
                    citationCount: rw.cited_by_count,
                    authors: (rw.authorships ?? []).slice(0, 3).map((a: any) => a.author?.display_name).filter(Boolean),
                    source: 'openalex',
                    url: safeExternalUrl(rw.doi || rw.id),
                  });
                }
              } catch {
                // Non-fatal
              }
            }
          }

          // Fetch up to 8 citing works metadata
          if (oaId && (data.cited_by_count ?? 0) > 0 && updated.citingPapers!.length === 0) {
            try {
              const { data: citingData } = await fetchWithCache<{ results?: any[] }>(
                `https://api.openalex.org/works?filter=cites:${oaId}&sort=cited_by_count:desc&per-page=8&select=id,doi,display_name,publication_year,cited_by_count,primary_location,authorships&mailto=${encodeURIComponent(getContactEmail())}`,
                'json',
                { timeoutMs: 9000 }
              );
              for (const cw of citingData.results ?? []) {
                updated.citingPapers!.push({
                  openAlexId: cleanOpenAlexId(cw.id),
                  doi: cleanDoi(cw.doi),
                  title: cw.display_name,
                  year: extractYear(cw.publication_year),
                  journal: cw.primary_location?.source?.display_name,
                  citationCount: cw.cited_by_count,
                  authors: (cw.authorships ?? []).slice(0, 3).map((a: any) => a.author?.display_name).filter(Boolean),
                  source: 'openalex',
                  url: safeExternalUrl(cw.doi || cw.id),
                });
              }
            } catch {
              // Non-fatal
            }
          }

          addProvenance('openalex', ['citations', 'topics', 'relatedPapers', 'citingPapers', 'oa', 'funders'], `https://openalex.org/${oaId}`);
          statuses.push({ provider: 'openalex', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          statuses.push({
            provider: 'openalex',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  } else {
    statuses.push({ provider: 'openalex', status: 'skipped', durationMs: 0, note: 'No DOI, PMID, or OpenAlex ID available.' });
  }

  // 2. NIH iCite (RCR, NIH percentile, APT)
  if (pmid) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const { data } = await fetchWithCache<{ data?: any[] }>(
            `https://icite.od.nih.gov/api/pubs?pmids=${encodeURIComponent(pmid)}&format=json`,
            'json',
            { timeoutMs: 10000 }
          );
          const rec = data?.data?.[0];
          if (!rec) throw new Error('PMID not indexed in NIH iCite');
          const icite: ICiteMetrics = {
            rcr: typeof rec.relative_citation_ratio === 'number' ? rec.relative_citation_ratio : null,
            nihPercentile: typeof rec.nih_percentile === 'number' ? rec.nih_percentile : null,
            apt: typeof rec.apt === 'number' ? rec.apt : null,
            citationCount: typeof rec.citation_count === 'number' ? rec.citation_count : undefined,
            citationsPerYear: typeof rec.citations_per_year === 'number' ? rec.citations_per_year : undefined,
            expectedCitationsPerYear: typeof rec.expected_citations_per_year === 'number' ? rec.expected_citations_per_year : undefined,
            fieldCitationRate: typeof rec.field_citation_rate === 'number' ? rec.field_citation_rate : undefined,
            isClinical: Boolean(rec.is_clinical),
            isResearchArticle: Boolean(rec.is_research_article),
            provisional: Boolean(rec.provisional),
            human: typeof rec.human === 'number' ? rec.human : undefined,
            animal: typeof rec.animal === 'number' ? rec.animal : undefined,
            molecularCellular: typeof rec.molecular_cellular === 'number' ? rec.molecular_cellular : undefined,
          };
          updated.icite = icite;
          if (typeof rec.citation_count === 'number') {
            addCitationMetric('icite', rec.citation_count, 'NIH iCite biomedical citation count');
          }
          addProvenance('icite', ['rcr', 'nihPercentile', 'apt', 'citations'], `https://icite.od.nih.gov/analysis?pmids=${pmid}`);
          statuses.push({ provider: 'icite', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          statuses.push({
            provider: 'icite',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  } else {
    statuses.push({ provider: 'icite', status: 'skipped', durationMs: 0, note: 'Requires PMID (biomedical literature).' });
  }

  // 3. Unpaywall (legal OA status + best PDF)
  if (doi) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const url = `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(getContactEmail())}`;
          const { data } = await fetchWithCache<any>(url, 'json', { timeoutMs: 10000 });
          if (typeof data.is_oa === 'boolean') {
            updated.isOpenAccess = data.is_oa;
            updated.openAccessStatus = normalizeOpenAccessStatus(data.oa_status, data.is_oa);
          }
          if (data.best_oa_location) {
            const loc = data.best_oa_location;
            const u = safeExternalUrl(loc.url || loc.url_for_pdf);
            if (u) {
              addFullText({
                url: u,
                pdfUrl: safeExternalUrl(loc.url_for_pdf),
                source: 'unpaywall',
                hostType: loc.host_type === 'repository' ? 'repository' : 'publisher',
                license: loc.license ?? undefined,
                version: loc.version ?? undefined,
                isOpenAccess: true,
              });
            }
            if (!updated.license && loc.license) updated.license = loc.license;
          }
          addProvenance('unpaywall', ['openAccess', 'fullTextLocations', 'license'], `https://api.unpaywall.org/v2/${doi}`);
          statuses.push({ provider: 'unpaywall', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          statuses.push({
            provider: 'unpaywall',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  } else {
    statuses.push({ provider: 'unpaywall', status: 'skipped', durationMs: 0, note: 'Requires DOI.' });
  }

  // 4. Crossref detail (retraction / update-to notices, funders, references list)
  if (doi) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const url = `https://api.crossref.org/works/${encodeURIComponent(doi)}?mailto=${encodeURIComponent(getContactEmail())}`;
          const { data } = await fetchWithCache<{ message?: any }>(url, 'json', { timeoutMs: 10000 });
          if (!data?.message) throw new Error('DOI not found in Crossref');
          const mapped = mapCrossrefItem(data.message);
          if (mapped.citationCount !== null) {
            addCitationMetric('crossref', mapped.citationCount);
          }
          if (mapped.referenceCount !== null) {
            updated.referenceCount = Math.max(updated.referenceCount ?? 0, mapped.referenceCount);
          }
          for (const f of mapped.integrityFlags) {
            if (!updated.integrityFlags.some((ef) => ef.type === f.type && ef.source === f.source && ef.label === f.label)) {
              updated.integrityFlags.push(f);
            }
          }
          for (const funder of mapped.funders) {
            if (!updated.funders.some((ef) => ef.name.toLowerCase() === funder.name.toLowerCase())) {
              updated.funders.push(funder);
            }
          }
          if (Array.isArray(data.message.reference) && updated.references!.length === 0) {
            const refs: ReferenceItem[] = data.message.reference.slice(0, 25).map((r: any) => ({
              doi: cleanDoi(r.DOI),
              title: cleanScholarlyText(r['article-title'] || r.unstructured),
              authors: r.author ? [r.author] : undefined,
              year: extractYear(r.year),
              journal: r['journal-title'],
              source: 'crossref' as const,
              url: cleanDoi(r.DOI) ? `https://doi.org/${cleanDoi(r.DOI)}` : undefined,
            }));
            updated.references = refs.filter((r) => Boolean(r.title || r.doi));
          }
          addProvenance('crossref', ['integrityFlags', 'references', 'funders', 'citations'], `https://doi.org/${doi}`);
          statuses.push({ provider: 'crossref', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          statuses.push({
            provider: 'crossref',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  }

  // 5. OpenCitations v2 (independent open citation count)
  if (doi) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const { data } = await fetchWithCache<Array<{ count?: string }>>(
            `https://api.opencitations.net/index/v2/citation-count/doi:${encodeURIComponent(doi)}`,
            'json',
            { timeoutMs: 9000 }
          );
          const countVal = parseInt(String(data?.[0]?.count ?? ''), 10);
          if (Number.isFinite(countVal)) {
            addCitationMetric('opencitations', countVal, 'OpenCitations Index v2');
            addProvenance('opencitations', ['citations']);
            statuses.push({ provider: 'opencitations', status: 'ok', durationMs: Date.now() - started });
          } else {
            statuses.push({ provider: 'opencitations', status: 'skipped', durationMs: Date.now() - started, note: 'No record indexed.' });
          }
        } catch (err) {
          statuses.push({
            provider: 'opencitations',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  }

  // 6. Europe PMC references / citations check
  if (pmid || doi) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const q = pmid ? `EXT_ID:${pmid} AND SRC:MED` : `DOI:"${doi}"`;
          const { data } = await fetchWithCache<any>(
            `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&resultType=core&pageSize=1`,
            'json',
            { timeoutMs: 9000 }
          );
          const rec = data?.resultList?.result?.[0];
          if (!rec) throw new Error('Not found in Europe PMC');
          if (typeof rec.citedByCount === 'number') {
            addCitationMetric('europepmc', rec.citedByCount);
          }
          if (!updated.abstract && rec.abstractText) {
            updated.abstract = cleanScholarlyText(rec.abstractText);
          }
          if (rec.isRetracted === 'Y' && !updated.integrityFlags.some((f) => f.source === 'europepmc' && f.type === 'retracted')) {
            updated.integrityFlags.push({
              type: 'retracted',
              label: 'Retracted publication',
              source: 'europepmc',
            });
          }
          addProvenance('europepmc', ['citations', 'abstract', 'integrity']);
          statuses.push({ provider: 'europepmc', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          statuses.push({
            provider: 'europepmc',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  }

  // 7. Semantic Scholar (TL;DR, influentialCitationCount, fields)
  if (doi || pmid) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const s2Id = doi ? `DOI:${doi}` : `PMID:${pmid}`;
          const headers: Record<string, string> = {};
          if (process.env.SEMANTIC_SCHOLAR_API_KEY?.trim()) {
            headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY.trim();
          }
          const url = `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(s2Id)}?fields=paperId,tldr,citationCount,influentialCitationCount,referenceCount,fieldsOfStudy,openAccessPdf,abstract`;
          const { data } = await fetchWithCache<any>(url, 'json', {
            headers,
            timeoutMs: 9000,
            retries: 0,
          });
          if (data?.paperId) updated.identifiers.semanticScholarId = data.paperId;
          if (data?.tldr?.text) updated.tldr = data.tldr.text;
          if (typeof data?.influentialCitationCount === 'number') {
            updated.influentialCitationCount = data.influentialCitationCount;
          }
          if (typeof data?.citationCount === 'number') {
            addCitationMetric('semanticscholar', data.citationCount);
          }
          if (!updated.abstract && data?.abstract) updated.abstract = cleanScholarlyText(data.abstract);
          if (data?.openAccessPdf?.url) {
            addFullText({
              url: data.openAccessPdf.url,
              pdfUrl: data.openAccessPdf.url,
              source: 'semanticscholar',
              isOpenAccess: true,
            });
          }
          addProvenance('semanticscholar', ['tldr', 'influentialCitations', 'citations']);
          statuses.push({ provider: 'semanticscholar', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          statuses.push({
            provider: 'semanticscholar',
            status: 'error',
            durationMs: Date.now() - started,
            error: msg.includes('429')
              ? 'Rate limited on shared public tier (add SEMANTIC_SCHOLAR_API_KEY for reliable access).'
              : msg,
          });
        }
      })()
    );
  }

  // 8. CORE v3 (only when CORE_API_KEY is configured)
  if (process.env.CORE_API_KEY?.trim() && (doi || updated.title)) {
    tasks.push(
      (async () => {
        const started = Date.now();
        try {
          const query = doi ? `doi:"${doi}"` : `title:"${updated.title.slice(0, 120)}"`;
          const { data } = await fetchWithCache<any>(
            `https://api.core.ac.uk/v3/search/works?q=${encodeURIComponent(query)}&limit=1`,
            'json',
            {
              headers: { Authorization: `Bearer ${process.env.CORE_API_KEY!.trim()}` },
              timeoutMs: 9000,
              retries: 0,
            }
          );
          const rec = data?.results?.[0];
          if (rec?.downloadUrl) {
            addFullText({
              url: rec.downloadUrl,
              pdfUrl: rec.downloadUrl,
              source: 'core',
              hostType: 'repository',
              isOpenAccess: true,
            });
          }
          addProvenance('core', ['fullTextLocations']);
          statuses.push({ provider: 'core', status: 'ok', durationMs: Date.now() - started });
        } catch (err) {
          statuses.push({
            provider: 'core',
            status: 'error',
            durationMs: Date.now() - started,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })()
    );
  } else {
    statuses.push({
      provider: 'core',
      status: 'skipped',
      durationMs: 0,
      note: 'Optional CORE_API_KEY not configured on server.',
    });
  }

  await Promise.allSettled(tasks);

  // Re-evaluate citation count conflicts transparently
  const conflictList = updated.conflicts.filter((c) => c.field !== 'citationCount');
  if (updated.citationCounts.length >= 2) {
    const vals = updated.citationCounts.map((c) => c.count);
    const maxC = Math.max(...vals);
    const minC = Math.min(...vals);
    if (maxC - minC > 5 && maxC > 0 && (maxC - minC) / maxC > 0.25) {
      conflictList.push({
        field: 'citationCount',
        values: updated.citationCounts.map((c) => ({ provider: c.provider, value: c.count })),
      });
    }
  }
  updated.conflicts = conflictList;
  updated.enriched = true;
  updated.enrichedAt = nowIso();
  updated.fieldStatus = {
    ...updated.fieldStatus,
    abstract: updated.abstract ? 'verified' : 'missing',
    doi: updated.identifiers.doi ? 'verified' : 'missing',
    pmid: updated.identifiers.pmid ? 'verified' : 'missing',
    citationCount: conflictList.some((c) => c.field === 'citationCount')
      ? 'conflict'
      : updated.citationCount !== null
        ? 'verified'
        : 'missing',
    openAccess: updated.isOpenAccess !== null ? 'verified' : 'missing',
  };

  return { publication: updated, providerStatuses: statuses };
}
