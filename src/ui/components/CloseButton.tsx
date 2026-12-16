import { X } from "lucide-react";

export function CloseButton({
  onClick,
  label,
  testId,
}: {
  onClick: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label={label}
      className="obs-touch-target flex items-center justify-center rounded-lg bg-white/10 p-1.5 text-ink-secondary transition hover:bg-white/20 hover:text-white"
    >
      <X size={16} />
    </button>
  );
}
