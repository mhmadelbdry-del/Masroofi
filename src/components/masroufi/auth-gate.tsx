import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { rememberUser } from "@/lib/auth/remembered-user";
import { adoptOfflineOwner } from "@/lib/masroufi/offline";
import { isUnauthorized } from "@/lib/utils";
import { useSnapshot } from "@/lib/masroufi/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

export function Splash() {
  // The launch screen is one spinner on the app's own background: no verse, no logo,
  // no words. The shell keeps its cover up until this is really on the glass.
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
    <div className="flex min-h-dvh items-center justify-center bg-bg" role="status" aria-label="جارٍ التحميل">
      <span className="splash-spinner" aria-hidden="true" />
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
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
  if (isPending || (!!user && snapshot.isPending)) return <Splash />;
  if (!user) return <RedirectToSignIn />;
  return <>{children}</>;
}

export function HouseholdGate({ children }: { children: ReactNode }) {
  const { data, isPending, error } = useSnapshot();
  if (isPending) return <Splash />;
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
