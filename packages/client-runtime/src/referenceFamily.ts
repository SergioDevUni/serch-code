import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { assistantCitationLabel } from "@t3tools/shared/assistantCitations";

// Base sRGB colors. Each renderer solves contrast against its actual surfaces.
const files = "#558ac0";
const conversations = "#8f78ba";
const tools = "#b27654";

export const REFERENCE_ACCENTS = {
  image: files,
  video: files,
  file: files,
  mention: files,
  terminal: files,
  element: files,
  "preview-annotation": conversations,
  "review-comment": conversations,
  citation: conversations,
  thread: conversations,
  skill: tools,
  model: tools,
  environment: tools,
} as const;

export function quotePreview(citation: AssistantCitation) {
  return assistantCitationLabel({ ...citation, comment: undefined });
}

// Native editors have one label per atomic range. Only shorten the displayed text.
export function draftQuoteLabel(citation: AssistantCitation) {
  const quote = quotePreview(citation);
  return citation.comment ? quote + " · " + assistantCitationLabel(citation) : quote;
}
