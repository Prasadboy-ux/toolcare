'use client';

import clsx from 'clsx';
import { AlertCircle } from 'lucide-react';

interface FormFieldProps {
  id: string;
  label: string;
  helper?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

/** Accessible labeled form field wrapper (UI_UX_GUIDELINES.md §5, §9, strict 4 px spacing grid). */
export function FormField({
  id,
  label,
  helper,
  error,
  required,
  children,
  className,
}: FormFieldProps) {
  return (
    <div className={clsx('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="text-navy text-sm font-medium">
        {label}
        {required ? (
          <span aria-hidden="true" className="text-status-overdue ms-1">
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-status-overdue flex items-start gap-2 text-xs font-medium"
        >
          <AlertCircle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p id={`${id}-helper`} className="text-muted text-xs">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

export const inputClasses =
  'min-h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-navy placeholder:text-muted/70 transition-colors duration-150 ease-out focus:border-royal disabled:bg-bg disabled:text-muted md:min-h-10 md:text-sm';

export const selectClasses =
  'min-h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-navy transition-colors duration-150 ease-out focus:border-royal disabled:bg-bg disabled:text-muted md:min-h-10 md:text-sm';

export const textareaClasses =
  'min-h-24 w-full resize-y rounded-lg border border-input bg-white px-3 py-2 text-base text-navy placeholder:text-muted/70 transition-colors duration-150 ease-out focus:border-royal disabled:bg-bg disabled:text-muted md:text-sm';
