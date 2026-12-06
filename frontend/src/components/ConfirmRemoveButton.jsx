import { useState } from "react";
import { Trash2, X } from "lucide-react";

export default function ConfirmRemoveButton({
  onConfirm,
  isNonEmpty = true,
  label = "Remove",
  compact = false,
  ariaLabel = "Remove item",
}) {
  const [armed, setArmed] = useState(false);

  if (armed) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-2 py-0.5 text-[11px]">
        <button
          type="button"
          onClick={() => {
            setArmed(false);
            onConfirm();
          }}
          className="font-semibold text-[var(--danger)] underline hover:opacity-85"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={() => setArmed(false)}
          aria-label="Cancel removal"
          className="text-[var(--muted)] hover:text-[var(--text)]"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (isNonEmpty) setArmed(true);
        else onConfirm();
      }}
      aria-label={ariaLabel}
      className={
        compact
          ? "inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[var(--danger-bg)]/60 hover:text-[var(--danger)] focus-visible:text-[var(--danger)]"
          : "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-[var(--muted)] transition-colors hover:bg-[var(--danger-bg)]/60 hover:text-[var(--danger)] focus-visible:text-[var(--danger)]"
      }
    >
      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </button>
  );
}
