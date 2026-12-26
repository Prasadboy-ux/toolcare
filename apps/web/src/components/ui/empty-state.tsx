import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  /** One clear next action, when there is one. */
  action?: React.ReactNode;
}

/** Empty states carry a single next action (DESIGN_SPECIFICATION section 5). */
export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <section className="border-border flex flex-col items-center rounded-(--radius-card) border bg-white px-6 py-12 text-center md:py-16">
      <div className="bg-bg text-navy mb-4 flex size-12 items-center justify-center rounded-full border border-border">
        <Icon size={24} aria-hidden="true" />
      </div>
      <h2 className="text-navy text-lg font-semibold">{title}</h2>
      <p className="text-muted mt-2 max-w-prose text-sm">{description}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </section>
  );
}
