/**
 * Removes the static #seo-fallback block from index.html once React has
 * mounted. The block exists only for crawlers that don't execute JavaScript
 * (GPTBot, ClaudeBot, PerplexityBot, social scrapers); real users get the
 * live app and must never see both.
 */
export function removeSeoFallback(): void {
  document.getElementById('seo-fallback')?.remove();
}
