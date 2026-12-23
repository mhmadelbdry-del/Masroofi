import { cn } from "@/lib/utils";
import { genderOf } from "@/lib/masroufi/gender";

/** ♂ — a circle with the arrow leaving it at the top right. */
function MaleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
      <circle cx="9.5" cy="14.5" r="5" />
      <path d="M13.2 10.8 19.5 4.5" />
      <path d="M15.4 4.5h4.1v4.1" />
    </svg>
  );
}

/** ♀ — a circle with the stem and crossbar under it. */
function FemaleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
      <circle cx="12" cy="9" r="5" />
      <path d="M12 14v6" />
      <path d="M9.2 17.4h5.6" />
    </svg>
  );
}

/**
 * The avatar in front of a member's name. It says whether the name is a man's
 * or a woman's, so the two people in a household are told apart at a glance;
 * a name the app cannot read keeps its first letter instead of guessing.
 */
export function MemberDot({
  name,
  gender: answered,
  size = "md",
  active = false,
}: {
  name: string;
  /** What the person said about themselves; read from the name when there is no answer. */
  gender?: "male" | "female" | null;
  size?: "sm" | "md";
  active?: boolean;
}) {
  const gender = answered ?? genderOf(name);
  const initial = name.trim().charAt(0) || "؟";
  const dim = size === "sm" ? "size-7" : "size-9";
  const mark = size === "sm" ? "size-[15px]" : "size-[18px]";
  return (
    <span
      className={cn(
        "grid place-items-center rounded-full font-semibold",
        dim,
        gender === "unknown" && (size === "sm" ? "text-xs" : "text-sm"),
        // Ink on paper, not the accent: in the sketch theme the accent fill is pale
        // and a white mark on it disappears. This reads in both modes.
        "bg-fg/10 text-fg ring-1 ring-fg/20",
      )}
      title={name}
      aria-label={gender === "female" ? `${name} — أنثى` : gender === "male" ? `${name} — ذكر` : name}
      data-gender={gender}
    >
      {gender === "female" ? (
        <FemaleMark className={mark} />
      ) : gender === "male" ? (
        <MaleMark className={mark} />
      ) : (
        initial
      )}
    </span>
  );
}
