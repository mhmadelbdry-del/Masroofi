import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type InlineSelectOption = { value: string; label: string; hint?: string; menuLabel?: string };

// A picker that opens its list inside the page instead of a native full-screen
// sheet. Use it anywhere the user is choosing one item from a list.
export function InlineSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "اختر…",
  className,
  listClassName,
  disabled = false,
  ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: InlineSelectOption[];
  placeholder?: string;
  className?: string;
  listClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const autoId = useId();
  const listId = `${id ?? autoId}-list`;
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrap} data-inline-select-open={open ? "true" : undefined} className={cn("relative", className)}>
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => {
          const rect = wrap.current?.getBoundingClientRect();
          setDropUp(rect ? window.innerHeight - rect.bottom < 300 : false);
          setOpen((current) => !current);
        }}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 text-sm disabled:opacity-60"
      >
        <span className={cn("truncate text-right", !selected && "text-subtle")}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("size-4 shrink-0 text-subtle transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <ul
          id={listId}
          className={cn(
            "absolute z-30 max-h-56 w-full overflow-y-auto overscroll-contain rounded-md border border-border bg-surface py-1 shadow-nav",
            dropUp ? "bottom-full mb-1" : "top-full mt-1",
            listClassName,
          )}
        >
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                aria-current={option.value === value ? "true" : undefined}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex min-h-10 w-full items-center justify-between gap-2 px-3 text-right text-sm hover:bg-surface-2",
                  option.value === value && "bg-surface-2 font-medium",
                )}
              >
                {option.menuLabel ? (
                  <>
                    <span className="truncate text-start">{option.menuLabel}</span>
                    <span className="shrink-0 tabular-nums">{option.label}</span>
                  </>
                ) : (
                  <span className="truncate">{option.label}</span>
                )}
                {option.hint ? (
                  <span className="shrink-0 text-xs text-subtle">{option.hint}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
