import type { LucideIcon } from 'lucide-react';

interface StatusPageProps {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: React.ReactNode;
}

/** Full-width message used by the 403, 404 and 500 pages and by the error boundary. */
export function StatusPage({ icon: Icon, title, description, children }: StatusPageProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
      <div className="bg-bg text-navy mb-4 flex size-14 items-center justify-center rounded-full">
        <Icon size={28} aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted mt-3 text-base">{description}</p>
      {children ? <div className="mt-8 flex flex-wrap justify-center gap-3">{children}</div> : null}
    </div>
  );
}
