export type LiteratureProviderId =
  | 'openalex'
  | 'europepmc'
  | 'pubmed'
  | 'crossref'
  | 'arxiv'
  | 'biorxiv'
  | 'medrxiv'
  | 'openaire'
  | 'doaj'
  | 'hal';

export type EnrichmentProviderId =
  | 'openalex'
  | 'icite'
  | 'europepmc'
  | 'opencitations'
  | 'crossref'
  | 'unpaywall'
  | 'semanticscholar'
  | 'core';

export type AnyProviderId = LiteratureProviderId | EnrichmentProviderId | 'datacite' | 'zenodo' | 'figshare' | 'dryad' | 'github' | 'nih_reporter' | 'openaire_projects' | 'clinicaltrials' | 'orcid' | 'ror' | 'pubchem' | 'uniprot' | 'cordis' | 'who_ictrp';

export type MetadataFieldStatus = 'verified' | 'inferred' | 'missing' | 'conflict';

export type DocumentType =
  | 'journal-article'
  | 'preprint'
  | 'review'
  | 'conference-paper'
  | 'book-chapter'
  | 'book'
  | 'thesis'
  | 'dataset'
  | 'clinical-trial'
  | 'report'
  | 'retraction'
  | 'erratum'
  | 'other';

export type OpenAccessStatus = 'gold' | 'green' | 'hybrid' | 'bronze' | 'closed' | 'unknown';

export interface Author {
  name: string;
  given?: string;
  family?: string;
  orcid?: string;
  affiliations?: string[];
  openAlexId?: string;
  isCorresponding?: boolean;
}

export interface FullTextLocation {
  url: string;
  pdfUrl?: string;
  source: AnyProviderId;
  hostType?: 'publisher' | 'repository' | 'preprint' | 'unknown';
  license?: string;
  version?: string;
  isOpenAccess: boolean;
}

export interface IntegrityFlag {
  type: 'retracted' | 'expression-of-concern' | 'correction' | 'erratum' | 'withdrawn' | 'updated';
  label: string;
  source: AnyProviderId;
  detail?: string;
  date?: string;
  referenceDoi?: string;
}

export interface ConflictRecord {
  field: 'title' | 'year' | 'journal' | 'citationCount' | 'openAccess' | 'documentType' | 'abstract';
  values: Array<{
    provider: AnyProviderId;
    value: string | number | boolean;
  }>;
}

export interface CitationMetricByProvider {
  provider: AnyProviderId;
  count: number;
  retrievedAt: string;
  note?: string;
}

export interface ICiteMetrics {
  rcr?: number | null;
  nihPercentile?: number | null;
  apt?: number | null;
  citationCount?: number;
  citationsPerYear?: number;
  expectedCitationsPerYear?: number;
  fieldCitationRate?: number;
  isClinical?: boolean;
  isResearchArticle?: boolean;
  provisional?: boolean;
  human?: number;
  animal?: number;
  molecularCellular?: number;
}

export interface ReferenceItem {
  doi?: string;
  pmid?: string;
  openAlexId?: string;
  title?: string;
  authors?: string[];
  year?: number;
  journal?: string;
  citationCount?: number;
  source: AnyProviderId;
  url?: string;
}

export interface ResearchTopic {
  name: string;
  score?: number;
  field?: string;
  domain?: string;
  id?: string;
  source: AnyProviderId;
}

export interface FunderInfo {
  name: string;
  doi?: string;
  awardIds?: string[];
  source: AnyProviderId;
}

export interface ProvenanceEntry {
  provider: AnyProviderId;
  fields: string[];
  retrievedAt: string;
  url?: string;
}

export interface PublicationIdentifiers {
  doi?: string;
  pmid?: string;
  pmcid?: string;
  arxivId?: string;
  openAlexId?: string;
  semanticScholarId?: string;
  openAireId?: string;
  halId?: string;
  doajId?: string;
}

export interface Publication {
  id: string; // Deterministic canonical key
  title: string;
  abstract?: string;
  authors: Author[];
  year?: number;
  publishedDate?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  publisher?: string;
  language?: string;
  documentType: DocumentType;
  identifiers: PublicationIdentifiers;
  url?: string;
  pdfUrl?: string;
  isOpenAccess: boolean | null; // null distinguishes unknown/missing from verified false
  openAccessStatus: OpenAccessStatus;
  license?: string;
  citationCount: number | null;
  citationCounts: CitationMetricByProvider[];
  referenceCount: number | null;
  influentialCitationCount?: number | null;
  tldr?: string;
  keywords: string[];
  topics: ResearchTopic[];
  fullTextLocations: FullTextLocation[];
  funders: FunderInfo[];
  integrityFlags: IntegrityFlag[];
  sources: LiteratureProviderId[];
  sourceUrls: Partial<Record<LiteratureProviderId, string>>;
  provenance: ProvenanceEntry[];
  conflicts: ConflictRecord[];
  fieldStatus: Partial<Record<'abstract' | 'doi' | 'pmid' | 'journal' | 'year' | 'citationCount' | 'openAccess' | 'authors', MetadataFieldStatus>>;
  // Enrichment data populated lazily on investigation
  enriched?: boolean;
  enrichedAt?: string;
  enrichmentProviders?: EnrichmentProviderId[];
  icite?: ICiteMetrics;
  references?: ReferenceItem[];
  citingPapers?: ReferenceItem[];
  relatedPapers?: ReferenceItem[];
  retrievedAt: string;
  relevanceScore?: number;
  mergedCount?: number;
  queryBridgeNote?: string;
}

export interface SearchQuery {
  query: string;
  field: 'all' | 'title' | 'author' | 'journal' | 'doi' | 'keyword';
  yearFrom?: number;
  yearTo?: number;
  openAccessOnly?: boolean;
  documentType?: DocumentType | 'all';
  sort: 'relevance' | 'newest' | 'oldest' | 'citations';
  providers: LiteratureProviderId[];
  page: number;
  perProviderLimit: number;
}

export interface ProviderSearchStatus {
  provider: LiteratureProviderId;
  status: 'ok' | 'error' | 'skipped' | 'partial';
  count: number;
  totalEstimated?: number;
  durationMs: number;
  cached?: boolean;
  error?: string;
  note?: string;
}

export interface FederatedSearchResponse {
  query: SearchQuery;
  results: Publication[];
  totalMerged: number;
  totalRaw: number;
  duplicatesRemoved: number;
  providerStatuses: ProviderSearchStatus[];
  executedAt: string;
  cacheHit?: boolean;
}

export type ReadingStatus = 'unread' | 'skimmed' | 'reading' | 'read' | 'archived';

export interface LibraryEntry {
  publicationId: string;
  publication: Publication;
  savedAt: string;
  updatedAt: string;
  isFavorite: boolean;
  isImportant: boolean;
  readingStatus: ReadingStatus;
  tags: string[];
  notes: string;
  deletedAt?: string; // Soft delete support
}

export type ProjectType = 'project' | 'systematic-review' | 'reading-list';
export type ScreeningDecision = 'pending' | 'include' | 'exclude' | 'maybe';
export type ScreeningStage = 'identification' | 'title-abstract' | 'full-text' | 'included' | 'excluded';

export interface ProjectPublicationLink {
  publicationId: string;
  addedAt: string;
  decision: ScreeningDecision;
  stage: ScreeningStage;
  exclusionReason?: string;
  screeningNotes: string;
  rating?: number; // 1-5 relevance evaluation
  labels: string[];
  reviewedAt?: string;
  publicationSnapshot: Publication;
}

export interface ResearchProject {
  id: string;
  name: string;
  description: string;
  type: ProjectType;
  researchQuestion?: string;
  inclusionCriteria?: string;
  exclusionCriteria?: string;
  createdAt: string;
  updatedAt: string;
  items: ProjectPublicationLink[];
}

export interface TrackedCheckRecord {
  checkedAt: string;
  totalFound: number;
  newCount: number;
  newPublicationIds: string[];
  providerErrors: string[];
}

export interface TrackedSearch {
  id: string;
  label: string;
  searchQuery: SearchQuery;
  createdAt: string;
  lastCheckedAt?: string;
  seenIds: string[];
  seenTitleKeys: string[];
  unreadNewIds: string[];
  recentNewPublications: Publication[];
  history: TrackedCheckRecord[];
}

export interface ResearchDataset {
  id: string;
  title: string;
  description?: string;
  authors: string[];
  year?: number;
  doi?: string;
  url: string;
  repository: 'datacite' | 'zenodo' | 'figshare' | 'dryad';
  resourceType: string;
  license?: string;
  keywords: string[];
  downloads?: number;
  citations?: number;
}

export interface ResearchSoftware {
  id: string;
  name: string;
  description?: string;
  authors: string[];
  language?: string;
  stars?: number;
  forks?: number;
  license?: string;
  updatedAt?: string;
  url: string;
  doi?: string;
  source: 'github' | 'zenodo' | 'datacite';
  topics: string[];
}

export interface ResearchGrant {
  id: string;
  title: string;
  abstract?: string;
  agency: string;
  source: 'nih_reporter' | 'openaire_projects';
  projectNumber?: string;
  principalInvestigators: string[];
  organization?: string;
  country?: string;
  startDate?: string;
  endDate?: string;
  amount?: number;
  currency?: string;
  url?: string;
  keywords: string[];
}

export interface ClinicalTrialRecord {
  nctId: string;
  title: string;
  briefSummary?: string;
  status: string;
  phase?: string[];
  studyType?: string;
  conditions: string[];
  interventions: string[];
  sponsor?: string;
  enrollment?: number;
  startDate?: string;
  completionDate?: string;
  url: string;
}

export interface ResearcherProfile {
  id: string;
  name: string;
  orcid?: string;
  openAlexId?: string;
  affiliation?: string;
  country?: string;
  worksCount?: number;
  citedByCount?: number;
  hIndex?: number;
  topics: string[];
  url: string;
  source: 'openalex' | 'orcid';
}

export interface InstitutionProfile {
  id: string;
  name: string;
  rorId?: string;
  openAlexId?: string;
  country?: string;
  city?: string;
  types: string[];
  worksCount?: number;
  citedByCount?: number;
  homepageUrl?: string;
  source: 'ror' | 'openalex';
}

export interface ScientificConcept {
  id: string;
  name: string;
  description?: string;
  domain?: string;
  field?: string;
  subfield?: string;
  worksCount?: number;
  citedByCount?: number;
  siblings?: Array<{ id: string; name: string }>;
  keywords?: string[];
  source: 'openalex';
}

export interface ChemicalRecord {
  cid: number;
  name: string;
  formula?: string;
  molecularWeight?: string;
  iupacName?: string;
  smiles?: string;
  inChiKey?: string;
  url: string;
}

export interface ProteinRecord {
  accession: string;
  name: string;
  geneNames: string[];
  organism?: string;
  length?: number;
  reviewed: boolean;
  functionText?: string;
  url: string;
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  defaultProviders: LiteratureProviderId[];
  defaultSort: SearchQuery['sort'];
  defaultPerProvider: number;
  citationFormat: 'apa' | 'mla' | 'chicago' | 'vancouver' | 'ieee' | 'bibtex' | 'ris';
  autoEnrichOnInspect: boolean;
  lastSchemaVersion: number;
}

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'Meridian Scholar';
  library: LibraryEntry[];
  projects: ResearchProject[];
  trackedSearches: TrackedSearch[];
  preferences: UserPreferences;
  recentQueries: string[];
}

export interface ServerCapabilities {
  contactEmailConfigured: boolean;
  optionalKeys: {
    openAlexApiKey?: boolean;
    ncbiApiKey: boolean;
    semanticScholarApiKey: boolean;
    coreApiKey: boolean;
    githubToken: boolean;
  };
  cacheStats: {
    entries: number;
    maxEntries: number;
  };
  uptimeSeconds: number;
}

export interface AuditCycleRecord {
  cycle: number;
  focus: string;
  findings: string;
  changes: string;
  verification: string;
  status: 'completed' | 'documented-limit';
}

export interface ApiDirectoryEntry {
  id: string;
  name: string;
  category:
    | 'Core Literature Search'
    | 'Citation & Enrichment'
    | 'Researchers & Institutions'
    | 'Datasets & Software'
    | 'Grants & Funding'
    | 'Clinical & Molecular'
    | 'Integrity & Metadata';
  endpoint: string;
  authRequired: 'None' | 'Optional API Key' | 'API Key Required' | 'Polite Email Recommended';
  envKey?: string;
  rateLimit: string;
  status: 'integrated' | 'key-gated' | 'bridged' | 'unavailable';
  corsNote: string;
  provides: string;
  limitations?: string;
}
