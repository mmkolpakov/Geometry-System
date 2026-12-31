import { useEffect, useRef, type ReactNode } from "react";

export function ModalDialog({
  open,
  onClose,
  titleId,
  testId,
  maxWidthClass = "max-w-xl",
  fullBleed = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  titleId: string;
  testId?: string;
  maxWidthClass?: string;
  fullBleed?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropDownRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      const prevFocus = document.activeElement as HTMLElement | null;
      if (!dialog.open) {
        dialog.autofocus = true;
        dialog.showModal();
      }
      dialog.focus({ preventScroll: true });
      return () => {
        if (dialog.open) dialog.close();
        prevFocus?.focus?.({ preventScroll: true });
      };
    }

    if (dialog.open) {
      dialog.close();
    }
    return undefined;
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      data-testid={testId}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const closeBackdrop = backdropDownRef.current && e.target === e.currentTarget;
        backdropDownRef.current = false;
        if (closeBackdrop) onClose();
      }}
      className={
        fullBleed
          ? "obs-modal obs-modal-fullbleed pointer-events-auto text-ink-secondary"
          : `obs-modal pointer-events-auto w-full ${maxWidthClass} text-ink-secondary`
      }
    >
      {open && (
        <div
          className={
            fullBleed
              ? "h-full w-full overflow-hidden rounded-xl border border-accent/14 bg-panel-sunken text-ink-secondary shadow-2xl"
              : "obs-panel obs-scroll max-h-[86dvh] w-full overflow-y-auto rounded-2xl bg-panel-bar/96 p-5 sm:p-6 text-ink-secondary backdrop-blur-xl"
          }
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>
      )}
    </dialog>
  );
}
