import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { rememberUser } from "@/lib/auth/remembered-user";
import { adoptOfflineOwner } from "@/lib/masroufi/offline";
import { isUnauthorized } from "@/lib/utils";
import { useSnapshot } from "@/lib/masroufi/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStartupAnimation } from "./startup-loading";
import { AnimatedSplashIcon } from "./animated-splash-icon";

export function Splash({ label = "جاري التحميل…" }: { label?: string }) {
  const startup = useStartupAnimation();
  // The shell keeps its own launch cover up until this screen is really on the glass.
  // Marking it after a frame is what makes the handover exact instead of a guess.
  useEffect(() => {
    // Two frames: the first is scheduled before this screen is painted, the second runs
    // after it, so the shell is told only once the splash is actually on the glass.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => document.documentElement.setAttribute("data-masroofi-splash", "ready"));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      document.documentElement.removeAttribute("data-masroofi-splash");
    };
  }, []);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-0 text-center">
      <AnimatedSplashIcon onComplete={startup.finish} alreadyComplete={startup.complete} />
      {/* One line at every width: 18px is the largest size whose single line still
          fits the 342px phone, and the page drops its wide side padding to give it room. */}
      <p className="mt-2 text-[20.6px] whitespace-nowrap" style={{ fontFamily: '"Amiri Quran", serif' }}>
        ﴿ وَمَاۤ أَنفَقۡتُم مِّن شَیۡءࣲ فَهُوَ یُخۡلِفُهُۥۖ وَهُوَ خَیۡرُ ٱلرَّ ٰ⁠زِقِینَ ﴾
      </p>
      <p className="text-[18.3px] font-medium" style={{ fontFamily: '"Aref Ruqaa Author", "Noto Naskh Arabic", serif' }}>
        التطبيق بواسطة م محمد البدري
      </p>
      <p className="text-[16px] text-muted" style={{ fontFamily: '"Plex Arabic Splash", "IBM Plex Sans Arabic", sans-serif' }}>{label}</p>
    </div>
  );
}


/**
 * A weak connection does not fail, it just never answers: the auth request and the
 * snapshot stay pending, and the launch screen would sit there for as long as he is
 * willing to look at it. After this long without an answer the app says so instead,
 * and offers one button that tries again. Coming back online does the same thing on
 * its own, so a phone that reconnects never needs the tap.
 */
const STUCK_AFTER_MS = 8000;

function useStuck(waiting: boolean): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setStuck(false);
      return;
    }
    const timer = window.setTimeout(() => setStuck(true), STUCK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  return waiting && stuck;
}

/** One honest screen for "the book could not be reached", with a way out of it. */
function NoConnection({ onRetry }: { onRetry: () => void }) {
  useEffect(() => {
    const recover = () => onRetry();
    window.addEventListener("online", recover);
    return () => window.removeEventListener("online", recover);
  }, [onRetry]);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <WifiOff aria-hidden className="size-10 text-danger" />
      <p className="text-lg font-semibold text-fg">مفيش اتصال بالإنترنت</p>
      <p className="text-sm leading-6 text-muted">
        التطبيق مش قادر يوصل للنت. اتأكد من الشبكة وجرّب تاني.
      </p>
      <Button className="mt-1 min-w-40" onClick={onRetry}>
        إعادة المحاولة
      </Button>
    </div>
  );
}

/** Reloading is the retry: it re-asks for the user, the book and the page in one go. */
function useRetry(): () => void {
  return useCallback(() => {
    try {
      window.location.reload();
    } catch {
      // A WebView that refuses the reload still recovers on the next open.
    }
  }, []);
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const startup = useStartupAnimation();
  const snapshot = useSnapshot({ enabled: !!user && !isPending });
  // Remembered so a phone with no network opens on this person's book instead of
  // a sign-in screen that needs the network to work (see use-current-user).
  // The sandbox dev user is an identity too: its offline copy stays scoped like any other.
  const userId = user?.id ?? null;
  const userName = user?.displayName ?? null;
  const userEmail = user?.primaryEmail ?? null;
  const userImage = user?.profileImageUrl ?? null;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    // A different person on this phone: the offline copies and everything already in
    // memory belong to whoever was here before, so both go before anything is drawn.
    if (adoptOfflineOwner(userId)) queryClient.clear();
    rememberUser({ id: userId, displayName: userName, primaryEmail: userEmail, profileImageUrl: userImage });
  }, [userId, userName, userEmail, userImage, queryClient]);
  const waiting = isPending || !startup.complete || (!!user && snapshot.isPending);
  const stuck = useStuck(waiting);
  const retry = useRetry();
  // Only after the splash has had its chance: a fast load never shows this.
  if (stuck && isPending) return <NoConnection onRetry={retry} />;
  if (waiting) return <Splash label={isPending ? "جاري التحميل…" : "نجهّز دفتر البيت…"} />;
  if (!user) return <RedirectToSignIn />;
  return <>{children}</>;
}

export function HouseholdGate({ children }: { children: ReactNode }) {
  const { data, isPending, error } = useSnapshot();
  const stuck = useStuck(isPending);
  const retry = useRetry();
  // A first load that never answers is the same dead end as a login that never does.
  if (stuck) return <NoConnection onRetry={retry} />;
  if (isPending) return <Splash label="نجهّز دفتر البيت…" />;
  if (error && isUnauthorized(error)) return <RedirectToSignIn />;
  // A failed refresh is not a reason to hide the book we already have on the
  // phone: the last copy stays on screen until the network comes back.
  if (error && !data?.household) {
    // Offline with nothing saved is not a failure to explain in error words: the
    // book simply has not been opened on this phone yet.
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-fg">{offline ? "دفترك محتاج نت أول مرة" : "تعذر تحميل البيانات"}</p>
        <p className="text-sm text-muted">
          {offline ? "افتح الشبكة مرة واحدة عشان دفترك يتحفظ على الجهاز، وبعدها هيفتح أوفلاين." : error.message}
        </p>
      </div>
    );
  }
  if (!data?.household) return <Navigate to="/onboarding" />;
  return <>{children}</>;
}
