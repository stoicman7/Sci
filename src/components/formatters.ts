import { AnyProviderId, DocumentType, ReadingStatus, ScreeningDecision } from '../types/research';

export const PROVIDER_LABELS: Record<string, string> = {
  openalex: 'OpenAlex',
  europepmc: 'Europe PMC',
  pubmed: 'PubMed',
  crossref: 'Crossref',
  arxiv: 'arXiv',
  biorxiv: 'bioRxiv',
  medrxiv: 'medRxiv',
  openaire: 'OpenAIRE',
  doaj: 'DOAJ',
  hal: 'HAL',
  icite: 'NIH iCite',
  opencitations: 'OpenCitations',
  unpaywall: 'Unpaywall',
  semanticscholar: 'Semantic Scholar',
  core: 'CORE',
  datacite: 'DataCite',
  zenodo: 'Zenodo',
  figshare: 'Figshare',
  dryad: 'Dryad',
  github: 'GitHub',
  nih_reporter: 'NIH RePORTER',
  openaire_projects: 'OpenAIRE Projects',
  clinicaltrials: 'ClinicalTrials.gov',
  orcid: 'ORCID',
  ror: 'ROR',
  pubchem: 'PubChem',
  uniprot: 'UniProt',
};

export function providerLabel(id: AnyProviderId | string): string {
  return PROVIDER_LABELS[id] ?? id;
}

export function formatDocType(type: DocumentType): string {
  switch (type) {
    case 'journal-article': return 'Journal article';
    case 'preprint': return 'Preprint';
    case 'review': return 'Review';
    case 'conference-paper': return 'Conference paper';
    case 'book-chapter': return 'Book chapter';
    case 'book': return 'Book';
    case 'thesis': return 'Thesis';
    case 'dataset': return 'Dataset';
    case 'clinical-trial': return 'Clinical trial';
    case 'report': return 'Report';
    case 'retraction': return 'Retraction';
    case 'erratum': return 'Erratum';
    default: return 'Publication';
  }
}

export function formatReadingStatus(status: ReadingStatus): string {
  switch (status) {
    case 'unread': return 'Unread';
    case 'skimmed': return 'Skimmed';
    case 'reading': return 'Reading';
    case 'read': return 'Read';
    case 'archived': return 'Archived';
  }
}

export function formatDecision(decision: ScreeningDecision): string {
  switch (decision) {
    case 'pending': return 'Pending';
    case 'include': return 'Included';
    case 'exclude': return 'Excluded';
    case 'maybe': return 'Maybe';
  }
}

export function formatNumber(n?: number | null): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US');
}

export function formatCurrency(amount?: number, currency = 'USD'): string {
  if (amount === undefined || !Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString('en-US')}`;
  }
}
