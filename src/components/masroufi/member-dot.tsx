import { cn } from "@/lib/utils";
import { genderOf } from "@/lib/masroufi/gender";

/**
 * Head and shoulders, drawn in the same ink line as the rest of the sketch
 * theme. Two shapes only, because the chip draws this at 16px: a head and the
 * shoulders under it, and for a woman a hair shape that falls past the jaw.
 */
function ManAvatar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <circle cx="12" cy="8.3" r="3.9" />
      <path d="M12 13.4c-3.9 0-7 2.7-7 6.5 0 .3.2.5.5.5h13c.3 0 .5-.2.5-.5 0-3.8-3.1-6.5-7-6.5Z" />
    </svg>
  );
}

function WomanAvatar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      {/* Solid shapes, not lines: at the chip's 16px the outline version closed up
          into a smudge. The hair sits behind the head in a lighter ink so the two
          shapes stay apart. */}
      <rect opacity={0.5} x={7.3} y={3.5} width={9.4} height={13} rx={4.7} />
      <circle cx="12" cy="9" r="3.4" />
      <path d="M12 13.9c-3.6 0-6.5 2.5-6.5 6 0 .3.2.5.5.5h12c.3 0 .5-.2.5-.5 0-3.5-2.9-6-6.5-6Z" />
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
  const mark = size === "sm" ? "size-[18px]" : "size-[22px]";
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
        <WomanAvatar className={mark} />
      ) : gender === "male" ? (
        <ManAvatar className={mark} />
      ) : (
        initial
      )}
    </span>
  );
}
