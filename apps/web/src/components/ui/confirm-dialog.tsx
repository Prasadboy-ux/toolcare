'use client';

import { useEffect, useRef } from 'react';
import { buttonClasses } from './button';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/** Confirmation modal built on native <dialog> for Escape handling and focus management. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  busy,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const lastClickMsRef = useRef(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      // Reset double-click debounce whenever the dialog opens for a new action.
      lastClickMsRef.current = 0;
      dialog.showModal();
    }
    if (!open && dialog.open) {
      lastClickMsRef.current = 0;
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      className="sheet border-border m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--radius-card) border bg-white p-6 text-left shadow-lg"
    >
      <h2 id="confirm-dialog-title" className="text-navy text-lg font-semibold">
        {title}
      </h2>
      <p className="text-muted mt-2 text-sm">{description}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className={buttonClasses('secondary')}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const now = Date.now();
            if (now - lastClickMsRef.current < 500) return;
            lastClickMsRef.current = now;
            void onConfirm();
          }}
          className={buttonClasses(destructive ? 'destructive' : 'primary')}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
