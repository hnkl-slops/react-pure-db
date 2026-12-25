interface CheckButtonProps {
  label: string;
  isChecked: boolean;
  /** A text color class. The ring takes that color. */
  color: string;
  onToggle: () => void;
}

export function CheckButton({ label, isChecked, color, onToggle }: CheckButtonProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      aria-label={label}
      onClick={onToggle}
      // The hit area reaches beyond the circle without moving the text.
      className={`group/check relative z-10 mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 border-current transition before:absolute before:-inset-2.5 aria-checked:border-solid aria-checked:bg-solid ${color}`}
    >
      <svg viewBox="0 0 16 16" className="size-3" fill="none" aria-hidden>
        <path
          d="M3 8.5 6.5 12 13 4.5"
          pathLength="1"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="1"
          className="stroke-current opacity-0 transition-[stroke-dashoffset] duration-200 [stroke-dashoffset:1] group-hover/check:opacity-60 group-hover/check:[stroke-dashoffset:0] group-aria-checked/check:stroke-white group-aria-checked/check:opacity-100 group-aria-checked/check:[stroke-dashoffset:0]"
        />
      </svg>
    </button>
  );
}
