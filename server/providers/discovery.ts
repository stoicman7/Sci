import {
  ChemicalRecord,
  ClinicalTrialRecord,
  InstitutionProfile,
  ProteinRecord,
  ResearchDataset,
  ResearcherProfile,
  ResearchGrant,
  ResearchSoftware,
  ScientificConcept,
} from '../../src/types/research';
import { cleanDoi, cleanOrcid, cleanScholarlyText, extractYear, safeExternalUrl } from '../../src/lib/normalize';
import { fetchWithCache, getContactEmail } from '../http';

// ---------------------------------------------------------------------------
// Datasets: DataCite, Zenodo, Figshare, Dryad
// ---------------------------------------------------------------------------
export async function discoverDatasets(query: string, limit = 12) {
  const per = Math.min(Math.max(limit, 1), 20);
  const items: ResearchDataset[] = [];
  const statuses: Array<{ source: string; status: string; count: number; error?: string }> = [];

  await Promise.all([
    // DataCite
    (async () => {
      try {
        const url = `https://api.datacite.org/dois?query=${encodeURIComponent(query)}&resource-type-id=dataset&page[size]=${per}`;
        const { data } = await fetchWithCache<{ data?: any[] }>(url, 'json', { timeoutMs: 11000 });
        const mapped: ResearchDataset[] = (data.data ?? []).map((d: any) => {
          const a = d.attributes ?? {};
          const doi = cleanDoi(a.doi || d.id);
          return {
            id: `datacite:${d.id}`,
            title: cleanScholarlyText(a.titles?.[0]?.title) ?? 'Untitled dataset',
            description: cleanScholarlyText(a.descriptions?.[0]?.description)?.slice(0, 420),
            authors: (a.creators ?? []).slice(0, 8).map((c: any) => c.name || [c.givenName, c.familyName].filter(Boolean).join(' ')).filter(Boolean),
            year: extractYear(a.publicationYear),
            doi,
            url: safeExternalUrl(a.url) || (doi ? `https://doi.org/${doi}` : 'https://commons.datacite.org/'),
            repository: 'datacite' as const,
            resourceType: a.types?.resourceTypeGeneral || 'Dataset',
            license: a.rightsList?.[0]?.rightsIdentifier || a.rightsList?.[0]?.rights,
            keywords: (a.subjects ?? []).map((s: any) => s.subject).filter(Boolean).slice(0, 8),
            citations: typeof a.citationCount === 'number' ? a.citationCount : undefined,
          };
        });
        items.push(...mapped);
        statuses.push({ source: 'DataCite', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'DataCite', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // Zenodo
    (async () => {
      try {
        const url = `https://zenodo.org/api/records?q=${encodeURIComponent(query)}&type=dataset&size=${per}`;
        const { data } = await fetchWithCache<{ hits?: { hits?: any[] } }>(url, 'json', { timeoutMs: 11000 });
        const mapped: ResearchDataset[] = (data.hits?.hits ?? []).map((r: any) => {
          const m = r.metadata ?? {};
          const doi = cleanDoi(r.doi || m.doi);
          return {
            id: `zenodo:${r.id}`,
            title: cleanScholarlyText(m.title) ?? 'Untitled Zenodo dataset',
            description: cleanScholarlyText(m.description)?.slice(0, 420),
            authors: (m.creators ?? []).slice(0, 8).map((c: any) => c.name).filter(Boolean),
            year: extractYear(m.publication_date),
            doi,
            url: safeExternalUrl(r.links?.html || (doi ? `https://doi.org/${doi}` : undefined)) ?? 'https://zenodo.org/',
            repository: 'zenodo' as const,
            resourceType: m.resource_type?.title || 'Dataset',
            license: m.license?.id,
            keywords: Array.isArray(m.keywords) ? m.keywords.slice(0, 8) : [],
            downloads: r.stats?.unique_downloads,
          };
        });
        items.push(...mapped);
        statuses.push({ source: 'Zenodo', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'Zenodo', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // Figshare
    (async () => {
      try {
        const { data } = await fetchWithCache<any[]>(
          'https://api.figshare.com/v2/articles/search',
          'json',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ search_for: query, page_size: Math.min(per, 10), item_type: 3 }),
            timeoutMs: 10000,
          }
        );
        const mapped: ResearchDataset[] = (Array.isArray(data) ? data : []).map((f: any) => ({
          id: `figshare:${f.id}`,
          title: cleanScholarlyText(f.title) ?? 'Untitled Figshare dataset',
          authors: [],
          year: extractYear(f.published_date),
          doi: cleanDoi(f.doi),
          url: safeExternalUrl(f.url_public_html) || 'https://figshare.com/',
          repository: 'figshare' as const,
          resourceType: f.defined_type_name || 'dataset',
          keywords: [],
        }));
        items.push(...mapped);
        statuses.push({ source: 'Figshare', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'Figshare', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // Dryad
    (async () => {
      try {
        const url = `https://datadryad.org/api/v2/search?q=${encodeURIComponent(query)}&per_page=${Math.min(per, 10)}`;
        const { data } = await fetchWithCache<any>(url, 'json', { timeoutMs: 11000 });
        const raw = data?._embedded?.['stash:datasets'] ?? [];
        const mapped: ResearchDataset[] = raw.map((d: any) => ({
          id: `dryad:${d.id || d.identifier}`,
          title: cleanScholarlyText(d.title) ?? 'Untitled Dryad dataset',
          description: cleanScholarlyText(d.abstract)?.slice(0, 420),
          authors: (d.authors ?? []).slice(0, 8).map((a: any) => [a.firstName, a.lastName].filter(Boolean).join(' ')).filter(Boolean),
          year: extractYear(d.publicationDate),
          doi: cleanDoi(d.identifier),
          url: safeExternalUrl(d.sharingLink || (d.identifier ? `https://doi.org/${cleanDoi(d.identifier)}` : undefined)) ?? 'https://datadryad.org/',
          repository: 'dryad' as const,
          resourceType: 'Curated dataset',
          license: d.license,
          keywords: Array.isArray(d.keywords) ? d.keywords.slice(0, 8) : [],
        }));
        items.push(...mapped);
        statuses.push({ source: 'Dryad', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'Dryad', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),
  ]);

  return { items, statuses };
}

// ---------------------------------------------------------------------------
// Software & Code: GitHub + Zenodo Software
// ---------------------------------------------------------------------------
export async function discoverSoftware(query: string, limit = 12) {
  const per = Math.min(Math.max(limit, 1), 20);
  const items: ResearchSoftware[] = [];
  const statuses: Array<{ source: string; status: string; count: number; error?: string }> = [];

  await Promise.all([
    (async () => {
      try {
        const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
        if (process.env.GITHUB_TOKEN?.trim()) {
          headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
        }
        const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${Math.min(per, 12)}`;
        const { data } = await fetchWithCache<{ items?: any[] }>(url, 'json', {
          headers,
          timeoutMs: 10000,
          retries: 0,
        });
        const mapped: ResearchSoftware[] = (data.items ?? []).map((repo: any) => ({
          id: `github:${repo.id}`,
          name: repo.full_name,
          description: repo.description ?? undefined,
          authors: repo.owner?.login ? [repo.owner.login] : [],
          language: repo.language ?? undefined,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          license: repo.license?.spdx_id ?? undefined,
          updatedAt: repo.pushed_at?.slice(0, 10),
          url: safeExternalUrl(repo.html_url) ?? 'https://github.com/',
          source: 'github' as const,
          topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 8) : [],
        }));
        items.push(...mapped);
        statuses.push({ source: 'GitHub', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'GitHub', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    (async () => {
      try {
        const url = `https://zenodo.org/api/records?q=${encodeURIComponent(query)}&type=software&size=${Math.min(per, 10)}`;
        const { data } = await fetchWithCache<{ hits?: { hits?: any[] } }>(url, 'json', { timeoutMs: 11000 });
        const mapped: ResearchSoftware[] = (data.hits?.hits ?? []).map((r: any) => {
          const m = r.metadata ?? {};
          const doi = cleanDoi(r.doi || m.doi);
          return {
            id: `zenodo-sw:${r.id}`,
            name: cleanScholarlyText(m.title) ?? 'Untitled software release',
            description: cleanScholarlyText(m.description)?.slice(0, 320),
            authors: (m.creators ?? []).slice(0, 5).map((c: any) => c.name).filter(Boolean),
            license: m.license?.id,
            updatedAt: m.publication_date,
            doi,
            url: safeExternalUrl(r.links?.html || (doi ? `https://doi.org/${doi}` : undefined)) ?? 'https://zenodo.org/',
            source: 'zenodo' as const,
            topics: Array.isArray(m.keywords) ? m.keywords.slice(0, 8) : [],
          };
        });
        items.push(...mapped);
        statuses.push({ source: 'Zenodo Software', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'Zenodo Software', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),
  ]);

  return { items, statuses };
}

// ---------------------------------------------------------------------------
// Grants & Funding: NIH RePORTER + OpenAIRE Projects (CORDIS bridge)
// ---------------------------------------------------------------------------
export async function discoverGrants(query: string, limit = 12) {
  const per = Math.min(Math.max(limit, 1), 15);
  const items: ResearchGrant[] = [];
  const statuses: Array<{ source: string; status: string; count: number; error?: string }> = [];

  await Promise.all([
    // NIH RePORTER v2
    (async () => {
      try {
        const { data } = await fetchWithCache<{ results?: any[] }>(
          'https://api.reporter.nih.gov/v2/projects/search',
          'json',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              criteria: { advanced_text_search: { operator: 'and', search_field: 'all', search_text: query } },
              offset: 0,
              limit: per,
            }),
            timeoutMs: 12000,
          }
        );
        const mapped: ResearchGrant[] = (data.results ?? []).map((p: any) => ({
          id: `nih:${p.appl_id}`,
          title: cleanScholarlyText(p.project_title) ?? 'Untitled NIH Grant',
          abstract: cleanScholarlyText(p.abstract_text)?.slice(0, 480),
          agency: p.agency_ic_admin?.name || 'NIH',
          source: 'nih_reporter' as const,
          projectNumber: p.project_num,
          principalInvestigators: (p.principal_investigators ?? []).map((pi: any) => pi.full_name).filter(Boolean).slice(0, 5),
          organization: p.organization?.org_name,
          country: p.organization?.org_country,
          startDate: p.project_start_date?.slice(0, 10),
          endDate: p.project_end_date?.slice(0, 10),
          amount: typeof p.award_amount === 'number' ? p.award_amount : undefined,
          currency: 'USD',
          url: safeExternalUrl(p.project_detail_url) || `https://reporter.nih.gov/project-details/${p.appl_id}`,
          keywords: typeof p.terms === 'string' ? p.terms.split(';').map((t: string) => t.trim()).filter(Boolean).slice(0, 6) : [],
        }));
        items.push(...mapped);
        statuses.push({ source: 'NIH RePORTER', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'NIH RePORTER', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // OpenAIRE Projects (includes CORDIS Horizon Europe / H2020)
    (async () => {
      try {
        const url = `https://api.openaire.eu/search/projects?keywords=${encodeURIComponent(query)}&format=json&size=${Math.min(per, 10)}`;
        const { data } = await fetchWithCache<any>(url, 'json', {
          headers: { Accept: '*/*' },
          timeoutMs: 12000,
        });
        const raw = data?.response?.results?.result;
        const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
        const mapped: ResearchGrant[] = list.map((item: any, idx: number) => {
          const proj = item?.metadata?.['oaf:entity']?.['oaf:project'] ?? {};
          const title = proj.title?.$ || proj.acronym?.$ || 'Untitled funded project';
          const funding = proj.fundingtree?.funder?.shortname?.$ || proj.fundingtree?.funder?.name?.$ || 'OpenAIRE Funder';
          const code = proj.code?.$;
          return {
            id: `oaire-proj:${code || idx}`,
            title: cleanScholarlyText(title) ?? 'Untitled project',
            abstract: cleanScholarlyText(proj.summary?.$)?.slice(0, 480),
            agency: String(funding),
            source: 'openaire_projects' as const,
            projectNumber: code,
            principalInvestigators: [],
            startDate: proj.startdate?.$,
            endDate: proj.enddate?.$,
            amount: Number.isFinite(Number(proj.fundedamount?.$)) ? Number(proj.fundedamount.$) : undefined,
            currency: proj.currency?.$ || 'EUR',
            url: code ? `https://explore.openaire.eu/search/project?projectId=${encodeURIComponent(item?.header?.['dri:objIdentifier']?.$ ?? '')}` : 'https://explore.openaire.eu/',
            keywords: Array.isArray(proj.subjects) ? proj.subjects.slice(0, 6).map((s: any) => s.$).filter(Boolean) : [],
          };
        });
        items.push(...mapped);
        statuses.push({ source: 'OpenAIRE Projects (incl. CORDIS)', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'OpenAIRE Projects', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),
  ]);

  return { items, statuses };
}

// ---------------------------------------------------------------------------
// Clinical Trials: ClinicalTrials.gov API v2
// ---------------------------------------------------------------------------
export async function discoverClinicalTrials(query: string, limit = 15) {
  const per = Math.min(Math.max(limit, 1), 25);
  try {
    const url = `https://clinicaltrials.gov/api/v2/studies?query.term=${encodeURIComponent(query)}&pageSize=${per}&format=json`;
    const { data } = await fetchWithCache<{ studies?: any[] }>(url, 'json', { timeoutMs: 12000 });
    const items: ClinicalTrialRecord[] = (data.studies ?? []).map((s: any) => {
      const p = s.protocolSection ?? {};
      const id = p.identificationModule ?? {};
      const status = p.statusModule ?? {};
      const desc = p.descriptionModule ?? {};
      const design = p.designModule ?? {};
      const cond = p.conditionsModule ?? {};
      const arms = p.armsInterventionsModule ?? {};
      const sponsor = p.sponsorCollaboratorsModule?.leadSponsor?.name;
      return {
        nctId: id.nctId,
        title: id.briefTitle || id.officialTitle || id.nctId,
        briefSummary: cleanScholarlyText(desc.briefSummary)?.slice(0, 480),
        status: status.overallStatus || 'UNKNOWN',
        phase: Array.isArray(design.phases) ? design.phases : [],
        studyType: design.studyType,
        conditions: Array.isArray(cond.conditions) ? cond.conditions.slice(0, 6) : [],
        interventions: (arms.interventions ?? []).map((i: any) => i.name).filter(Boolean).slice(0, 6),
        sponsor,
        enrollment: design.enrollmentInfo?.count,
        startDate: status.startDateStruct?.date,
        completionDate: status.primaryCompletionDateStruct?.date,
        url: `https://clinicaltrials.gov/study/${id.nctId}`,
      };
    });
    return { items, status: 'ok' };
  } catch (err) {
    return { items: [], status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}

// ---------------------------------------------------------------------------
// Researchers & Institutions: OpenAlex Authors, ORCID, ROR
// ---------------------------------------------------------------------------
export async function discoverResearchersAndInstitutions(query: string, limit = 10) {
  const per = Math.min(Math.max(limit, 1), 15);
  const researchers: ResearcherProfile[] = [];
  const institutions: InstitutionProfile[] = [];
  const statuses: Array<{ source: string; status: string; count: number; error?: string }> = [];

  await Promise.all([
    // OpenAlex Authors
    (async () => {
      try {
        const oaKey = process.env.OPENALEX_API_KEY?.trim();
        const url = `https://api.openalex.org/authors?search=${encodeURIComponent(query)}&per-page=${per}&mailto=${encodeURIComponent(getContactEmail())}${oaKey ? `&api_key=${encodeURIComponent(oaKey)}` : ''}`;
        const { data } = await fetchWithCache<{ results?: any[] }>(url, 'json', { timeoutMs: 10000 });
        const mapped: ResearcherProfile[] = (data.results ?? []).map((a: any) => ({
          id: `oa-author:${a.id}`,
          name: a.display_name,
          orcid: cleanOrcid(a.orcid),
          openAlexId: a.id?.match?.(/(A\d+)/)?.[1],
          affiliation: a.last_known_institutions?.[0]?.display_name,
          country: a.last_known_institutions?.[0]?.country_code,
          worksCount: a.works_count,
          citedByCount: a.cited_by_count,
          hIndex: a.summary_stats?.h_index,
          topics: (a.topics ?? []).slice(0, 4).map((t: any) => t.display_name).filter(Boolean),
          url: safeExternalUrl(a.id) ?? 'https://openalex.org/',
          source: 'openalex' as const,
        }));
        researchers.push(...mapped);
        statuses.push({ source: 'OpenAlex Authors', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'OpenAlex Authors', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // ORCID expanded-search
    (async () => {
      try {
        const url = `https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(query)}&rows=${Math.min(per, 8)}`;
        const { data } = await fetchWithCache<any>(url, 'json', { timeoutMs: 10000 });
        const raw = data?.['expanded-result'] ?? [];
        const mapped: ResearcherProfile[] = raw.map((r: any) => {
          const orcid = r['orcid-id'];
          const fullName = [r['given-names'], r['family-names']].filter(Boolean).join(' ') || orcid;
          const aff = Array.isArray(r['institution-name']) ? r['institution-name'][0] : undefined;
          return {
            id: `orcid:${orcid}`,
            name: fullName,
            orcid,
            affiliation: aff,
            topics: [],
            url: `https://orcid.org/${orcid}`,
            source: 'orcid' as const,
          };
        });
        researchers.push(...mapped);
        statuses.push({ source: 'ORCID', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'ORCID', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // ROR Organizations
    (async () => {
      try {
        const url = `https://api.ror.org/organizations?query=${encodeURIComponent(query)}`;
        const { data } = await fetchWithCache<{ items?: any[] }>(url, 'json', { timeoutMs: 10000 });
        const mapped: InstitutionProfile[] = (data.items ?? []).slice(0, per).map((org: any) => {
          const displayName =
            org.names?.find((n: any) => n.types?.includes('ror_display'))?.value ||
            org.names?.[0]?.value ||
            org.name ||
            'Unknown organization';
          const loc = org.locations?.[0]?.geonames_details;
          return {
            id: `ror:${org.id}`,
            name: displayName,
            rorId: org.id,
            country: loc?.country_name || org.country?.country_name,
            city: loc?.name || org.addresses?.[0]?.city,
            types: Array.isArray(org.types) ? org.types : [],
            homepageUrl: safeExternalUrl(org.links?.find?.((l: any) => l.type === 'website')?.value || org.links?.[0]),
            source: 'ror' as const,
          };
        });
        institutions.push(...mapped);
        statuses.push({ source: 'ROR', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'ROR', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),
  ]);

  return { researchers, institutions, statuses };
}

// ---------------------------------------------------------------------------
// Knowledge Graph & Biomedical Entities: OpenAlex Topics, PubChem, UniProt
// ---------------------------------------------------------------------------
export async function discoverKnowledge(query: string, limit = 10) {
  const per = Math.min(Math.max(limit, 1), 15);
  const concepts: ScientificConcept[] = [];
  const chemicals: ChemicalRecord[] = [];
  const proteins: ProteinRecord[] = [];
  const statuses: Array<{ source: string; status: string; count: number; error?: string }> = [];

  await Promise.all([
    // OpenAlex Topics
    (async () => {
      try {
        const oaKey = process.env.OPENALEX_API_KEY?.trim();
        const url = `https://api.openalex.org/topics?search=${encodeURIComponent(query)}&per-page=${per}&mailto=${encodeURIComponent(getContactEmail())}${oaKey ? `&api_key=${encodeURIComponent(oaKey)}` : ''}`;
        const { data } = await fetchWithCache<{ results?: any[] }>(url, 'json', { timeoutMs: 10000 });
        const mapped: ScientificConcept[] = (data.results ?? []).map((t: any) => ({
          id: t.id,
          name: t.display_name,
          description: t.description,
          domain: t.domain?.display_name,
          field: t.field?.display_name,
          subfield: t.subfield?.display_name,
          worksCount: t.works_count,
          citedByCount: t.cited_by_count,
          siblings: (t.siblings ?? []).slice(0, 6).map((s: any) => ({ id: s.id, name: s.display_name })),
          keywords: Array.isArray(t.keywords) ? t.keywords.slice(0, 8) : [],
          source: 'openalex' as const,
        }));
        concepts.push(...mapped);
        statuses.push({ source: 'OpenAlex Topics', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'OpenAlex Topics', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),

    // PubChem compound lookup (direct name query)
    (async () => {
      try {
        const term = query.trim().split(/\s+/).slice(0, 3).join(' ');
        const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(term)}/property/MolecularFormula,MolecularWeight,IUPACName,CanonicalSMILES,InChIKey/JSON`;
        const { data } = await fetchWithCache<any>(url, 'json', { timeoutMs: 8000, retries: 0 });
        const props = data?.PropertyTable?.Properties ?? [];
        const mapped: ChemicalRecord[] = props.slice(0, 4).map((p: any) => ({
          cid: p.CID,
          name: term,
          formula: p.MolecularFormula,
          molecularWeight: p.MolecularWeight,
          iupacName: p.IUPACName,
          smiles: p.CanonicalSMILES,
          inChiKey: p.InChIKey,
          url: `https://pubchem.ncbi.nlm.nih.gov/compound/${p.CID}`,
        }));
        chemicals.push(...mapped);
        statuses.push({ source: 'PubChem', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({
          source: 'PubChem',
          status: 'ok',
          count: 0,
          error: 'No exact compound name match for this query.',
        });
      }
    })(),

    // UniProtKB protein lookup
    (async () => {
      try {
        const url = `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(query)}&format=json&size=6`;
        const { data } = await fetchWithCache<{ results?: any[] }>(url, 'json', { timeoutMs: 10000, retries: 0 });
        const mapped: ProteinRecord[] = (data.results ?? []).map((u: any) => {
          const fnComment = (u.comments ?? []).find((c: any) => c.commentType === 'FUNCTION');
          const fnText = fnComment?.texts?.[0]?.value;
          return {
            accession: u.primaryAccession,
            name:
              u.proteinDescription?.recommendedName?.fullName?.value ||
              u.proteinDescription?.submissionNames?.[0]?.fullName?.value ||
              u.primaryAccession,
            geneNames: (u.genes ?? []).map((g: any) => g.geneName?.value).filter(Boolean).slice(0, 4),
            organism: u.organism?.scientificName,
            length: u.sequence?.length,
            reviewed: u.entryType?.includes('reviewed') && !u.entryType?.includes('unreviewed'),
            functionText: typeof fnText === 'string' ? fnText.slice(0, 320) : undefined,
            url: `https://www.uniprot.org/uniprotkb/${u.primaryAccession}/entry`,
          };
        });
        proteins.push(...mapped);
        statuses.push({ source: 'UniProt', status: 'ok', count: mapped.length });
      } catch (err) {
        statuses.push({ source: 'UniProt', status: 'error', count: 0, error: err instanceof Error ? err.message : String(err) });
      }
    })(),
  ]);

  return { concepts, chemicals, proteins, statuses };
}
