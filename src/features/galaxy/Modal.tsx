import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  role?: 'dialog' | 'alertdialog';
  labelledBy: string;
  describedBy?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  testId?: string;
  returnFocus?: () => HTMLElement | SVGElement | null;
}

// Nested modals (e.g. goal form over the sphere overlay) close topmost-first on Escape.
const modalStack: symbol[] = [];

export function Modal({
  role = 'dialog',
  labelledBy,
  describedBy,
  onClose,
  children,
  className,
  testId,
  returnFocus,
}: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;

  useEffect(() => {
    const id = Symbol('modal');
    const trigger = document.activeElement;
    modalStack.push(id);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== id) return;
      event.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const index = modalStack.indexOf(id);
      const wasTopmost = index === modalStack.length - 1;
      if (index >= 0) modalStack.splice(index, 1);
      if (!wasTopmost) return;
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        if ((trigger instanceof HTMLElement || trigger instanceof SVGElement) &&
            trigger !== document.body && trigger.isConnected && trigger.getClientRects().length) {
          trigger.focus();
        }
        if (document.activeElement === document.body) returnFocusRef.current?.()?.focus();
      });
    };
  }, []);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>(
      'input:not([type="hidden"]), select, textarea, button',
    );
    (target ?? root).focus();
  }, []);

  return (
    <div
      className="gx-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        data-testid={testId}
        className={`gx-modal${className ? ` ${className}` : ''}`}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}
