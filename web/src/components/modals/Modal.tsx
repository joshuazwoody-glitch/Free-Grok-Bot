import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getFocusWrapTarget } from './focus';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableElements(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) =>
    el.tabIndex >= 0 &&
    !el.closest('[hidden], [inert], [aria-hidden="true"]') &&
    el.getClientRects().length > 0
  );
}

/** Accessible modal dialog with keyboard focus containment and opener restoration. */
export function Modal({ onClose, children, className, label, top }: { onClose: () => void; children: ReactNode; className?: string; label: string; top?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;

      const dialog = ref.current;
      if (!dialog) return;
      const focusable = focusableElements(dialog);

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
    window.addEventListener('keydown', k, true);
    const t = setTimeout(() => {
      const dialog = ref.current;
      if (!dialog) return;
      const focusable = focusableElements(dialog);
      const preferred = focusable.find((el) => el.hasAttribute('autofocus'));
      (preferred ?? focusable[0] ?? dialog).focus();
    });
    return () => {
      window.removeEventListener('keydown', k, true);
      clearTimeout(t);
      if (prev?.isConnected) prev.focus();
    };
  }, []);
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
