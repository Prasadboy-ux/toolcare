/**
 * Content-Security-Policy builder (SEC-02 / F-023). The policy carries a per-request nonce, so
 * pages are rendered per request (see the root layout) rather than served as static HTML.
 *
 * Scripts are restricted to the per-request nonce with strict-dynamic; neither 'unsafe-inline'
 * nor 'unsafe-eval' is permitted in any environment. React sets inline `style` attributes, so
 * `style-src-attr` allows only those attributes while `style-src-elem` requires a nonce for
 * inline <style> elements and 'self' for external stylesheets.
 */
export function buildCsp(
  nonce: string,
  options: { isDevelopment: boolean; upgradeInsecureRequests?: boolean },
): string {
  const { isDevelopment, upgradeInsecureRequests = !isDevelopment } = options;
  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    `style-src 'self' 'nonce-${nonce}'`,
    `style-src-elem 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'none'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (upgradeInsecureRequests) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}
