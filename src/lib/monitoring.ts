import { Publication, TrackedSearch } from '../types/research';
import { cleanArxivId, cleanDoi, cleanPmid, normalizeTitleKey } from './normalize';

export interface DiffResult {
  newPublications: Publication[];
  updatedSeenIds: string[];
  updatedSeenTitleKeys: string[];
}

function getAllIdentifierKeys(pub: Publication): string[] {
  const keys = [pub.id];
  const doi = cleanDoi(pub.identifiers.doi);
  const pmid = cleanPmid(pub.identifiers.pmid);
  const arxiv = cleanArxivId(pub.identifiers.arxivId);
  if (doi) keys.push(`doi:${doi}`);
  if (pmid) keys.push(`pmid:${pmid}`);
  if (arxiv) keys.push(`arxiv:${arxiv}`);
  if (pub.identifiers.pmcid) keys.push(`pmcid:${pub.identifiers.pmcid.toUpperCase()}`);
  if (pub.identifiers.openAlexId) keys.push(`oa:${pub.identifiers.openAlexId}`);
  return keys;
}

/**
 * Compares newly retrieved publications against previously seen persistent IDs
 * and normalized title+year keys to identify genuinely new records without
 * repeatedly flagging already-seen publications.
 */
export function detectNewPublications(
  tracked: TrackedSearch,
  latestResults: Publication[]
): DiffResult {
  const seenIds = new Set(tracked.seenIds);
  const seenTitleKeys = new Set(tracked.seenTitleKeys);
  const newPublications: Publication[] = [];

  for (const pub of latestResults) {
    const idKeys = getAllIdentifierKeys(pub);
    const titleKey = `${normalizeTitleKey(pub.title)}::${pub.year ?? 'nd'}`;
    const alreadySeenById = idKeys.some((k) => seenIds.has(k));
    const alreadySeenByTitle = titleKey.length > 10 && seenTitleKeys.has(titleKey);

    if (!alreadySeenById && !alreadySeenByTitle) {
      newPublications.push(pub);
    }

    for (const k of idKeys) seenIds.add(k);
    if (titleKey.length > 10) seenTitleKeys.add(titleKey);
  }

  return {
    newPublications,
    updatedSeenIds: Array.from(seenIds),
    updatedSeenTitleKeys: Array.from(seenTitleKeys),
  };
}
