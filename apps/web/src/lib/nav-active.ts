/** True when `pathname` is `href` itself or a page below it (so /equipment/123 marks /equipment). */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
