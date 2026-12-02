import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getFocusWrapTarget } from './focus';

/** Accessible modal dialog with keyboard focus containment and opener restoration. */
export function Modal({ onClose, children, className, label, top }: { onClose: () => void; children: ReactNode; className?: string; label: string; top?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;

      const dialog = ref.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, object, embed, [contenteditable="true"], [tabindex]:not([tabindex="-1"])',
      )).filter((el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);

      if (focusable.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }

      const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
      const targetIndex = getFocusWrapTarget(currentIndex, focusable.length, e.shiftKey);
      if (targetIndex !== null) {
        e.preventDefault();
        focusable[targetIndex].focus();
      }
    };
    window.addEventListener('keydown', k);
    const t = setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>(
        '[autofocus], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      (el ?? ref.current)?.focus();
    });
    return () => {
      window.removeEventListener('keydown', k);
      clearTimeout(t);
      if (prev?.isConnected) prev.focus();
    };
  }, [onClose]);
  return createPortal(
    <div className="modal-root">
      <div className="modal-scrim" onMouseDown={onClose} />
      <div ref={ref} tabIndex={-1} className={`modal ${className ?? ''}`} role="dialog" aria-modal="true" aria-label={label} style={top !== undefined ? { marginTop: top } : undefined}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
