/**
 * Content-Security-Policy builder (SEC-02). The policy carries a per-request nonce, so pages are
 * rendered per request (see the root layout) rather than served as static HTML.
 *
 * `style-src` allows 'unsafe-inline' because React and the charting library set `style`
 * attributes; scripts, the higher-risk surface, are restricted to the nonce.
 */
export function buildCsp(
  nonce: string,
  options: { isDevelopment: boolean; upgradeInsecureRequests?: boolean },
): string {
  const { isDevelopment, upgradeInsecureRequests = !isDevelopment } = options;
  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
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
