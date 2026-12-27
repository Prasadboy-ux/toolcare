interface PageHeaderProps {
  title: string;
  /** Optional concise supporting line directly under the page title. */
  subtitle?: string;
  /** Alias for subtitle used by V2 schedule/compliance views. */
  description?: string;
  /** Primary action, aligned to the right on wider screens. */
  action?: React.ReactNode;
}

export function PageHeader({ title, subtitle, description, action }: PageHeaderProps) {
  const lead = subtitle ?? description;
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-navy text-2xl font-semibold tracking-tight">{title}</h1>
        {lead ? <p className="text-muted text-sm">{lead}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}
