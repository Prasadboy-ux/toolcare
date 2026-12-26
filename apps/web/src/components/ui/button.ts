import clsx from 'clsx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-royal text-white hover:bg-royal-strong',
  secondary: 'border border-input bg-white text-navy hover:bg-bg',
  ghost: 'text-royal-strong hover:bg-royal/10',
  destructive: 'bg-status-overdue text-white hover:bg-status-out',
};

/** Class names for a button or a link that looks like one. 44 px touch target, 40 px on desktop. */
export function buttonClasses(variant: ButtonVariant = 'primary'): string {
  return clsx(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 ease-out md:min-h-10',
    variants[variant],
  );
}
