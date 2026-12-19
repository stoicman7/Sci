import { decodeHtmlEntities } from '../src/lib/normalize';

/**
 * Lightweight, dependency-free XML tag extractors for arXiv Atom, PubMed efetch XML,
 * and OpenAIRE XML fallbacks.
 */
export function extractBlocks(xml: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    out.push(match[1]);
  }
  return out;
}

export function extractFirstTag(xml: string, tagName: string): string | undefined {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const match = xml.match(regex);
  if (!match) return undefined;
  return decodeHtmlEntities(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

export function extractAllTags(xml: string, tagName: string): string[] {
  return extractBlocks(xml, tagName)
    .map((content) =>
      decodeHtmlEntities(
        content.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      )
    )
    .filter(Boolean);
}

export function extractAttrValues(xml: string, tagName: string, attrName: string): string[] {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedAttr = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escapedTag}[^>]*\\s${escapedAttr}=["']([^"']+)["'][^>]*\\/?>`, 'gi');
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    out.push(decodeHtmlEntities(match[1]));
  }
  return out;
}

export function extractTagWithAttr(
  xml: string,
  tagName: string,
  attrName: string,
  attrValue: string
): string | undefined {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedAttr = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedVal = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(
    `<${escapedTag}[^>]*\\s${escapedAttr}=["']${escapedVal}["'][^>]*>([\\s\\S]*?)<\\/${escapedTag}>`,
    'i'
  );
  const match = xml.match(regex);
  if (!match) return undefined;
  return decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}
