import { notFound } from 'next/navigation';

// PAGE_INVENTORY lists /404. Visiting it must be a real 404, not a 200 that looks like one.
export default function NotFoundRoute(): never {
  notFound();
}
