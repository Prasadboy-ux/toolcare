/** True when `pathname` is `href` itself or, unless `exact` is set, a page below it. */
export function isActivePath(pathname: string, href: string, exact = false): boolean {
  if (href === '/' || exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
