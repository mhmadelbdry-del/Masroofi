import { cn } from "@/lib/utils";
import { genderOf } from "@/lib/masroufi/gender";

/**
 * Head and shoulders drawn as a small cartoon: skin, hair and a shirt in flat
 * colour, with the theme's ink line around every shape so it still reads as a
 * drawing on the sketch paper. Two shapes plus hair, because the chip draws this
 * at 18px and anything finer turns to mush.
 */
const SKIN = "#efc6a1";
const HAIR = "#7a5334";
const SHIRT = "#4f8a7d";

function ManAvatar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path
        d="M12 13.1c-3.7 0-6.6 2.4-6.6 5.6 0 .5.4.9.9.9h11.4c.5 0 .9-.4.9-.9 0-3.2-2.9-5.6-6.6-5.6Z"
        fill={SHIRT}
        stroke="currentColor"
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <circle cx="12" cy="8.6" r="4" fill={SKIN} stroke="currentColor" strokeWidth={1} />
      <path
        d="M8 8.6c0-2.6 1.7-4.4 4-4.4s4 1.8 4 4.4c-.5-1.6-1.9-2.6-4-2.6s-3.5 1-4 2.6Z"
        fill={HAIR}
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WomanAvatar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      {/* The hair is a shape behind the head that runs down past the jaw: that, not
          the outline, is what tells her apart from him at this size. */}
      <rect x={6.7} y={3.8} width={10.6} height={10.4} rx={5.3} fill={HAIR} stroke="currentColor" strokeWidth={1} />
      <path
        d="M12 13.4c-3.6 0-6.4 2.3-6.4 5.4 0 .5.4.9.9.9h11c.5 0 .9-.4.9-.9 0-3.1-2.8-5.4-6.4-5.4Z"
        fill={SHIRT}
        stroke="currentColor"
        strokeWidth={1}
        strokeLinejoin="round"
      />
      <circle cx="12" cy="8.8" r="3.8" fill={SKIN} stroke="currentColor" strokeWidth={1} />
      <path
        d="M8.4 7.8c.5-2.1 1.9-3.3 3.6-3.3s3.1 1.2 3.6 3.3c-.7-1.3-2-2-3.6-2s-2.9.7-3.6 2Z"
        fill={HAIR}
        stroke="currentColor"
        strokeWidth={1}
        strokeLinejoin="round"
      />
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
