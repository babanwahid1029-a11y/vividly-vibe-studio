import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  onClose?: () => void;
  labelledBy: string;
  children: ReactNode;
}

/** Accessible modal using the native <dialog> element (focus trap + Esc built in). */
export default function Modal({ open, onClose, labelledBy, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose?.();
      }}
    >
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
