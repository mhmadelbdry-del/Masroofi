import { useEffect, useState } from "react";
import { authClient, authEnabled } from "./client";
import { readRememberedUser } from "./remembered-user";

/** Normalized user shape used across the app, auth on or off. */
export type AppUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
  /** True when this is the sandbox/dev fallback (auth not configured). */
  isDevFallback: boolean;
};

/**
 * Stable fallback user, used ONLY when auth is disabled
 * (`VITE_AUTH_ENABLED=false`, the shipped default). With auth on, the sandbox
 * live preview does real sign-in via the baked preview client. Its id is
 * `"dev-user"` — the SAME id `verify.server.ts` returns server-side — so per-user
 * rows written in that mode belong to one consistent owner.
 */
export const DEV_USER: AppUser = {
  id: "dev-user",
  displayName: "Dev User",
  primaryEmail: "dev@example.com",
  profileImageUrl: null,
  isDevFallback: true,
};

/** `useCurrentUserState()` result: the user plus the session-loading flag. */
export type CurrentUserState = {
  /** The user — `null` BOTH while the session loads and when signed out. */
  user: AppUser | null;
  /** True while the session is still resolving — don't treat `user: null` as signed out yet. */
  isPending: boolean;
};

/**
 * Current user + loading state. Same behavior in live preview and when deployed:
 *   - Auth enabled -> the real signed-in user; `user` is `null` while
 *                            the session resolves (`isPending: true`) and when
 *                            signed out (`isPending: false`). Session comes from
 *                            Better Auth `useSession()` → `/api/auth/get-session`
 *                            (cookie when deployed; bearer in live preview).
 *   - Auth disabled (`VITE_AUTH_ENABLED=false`) -> `DEV_USER`, never pending.
 *
 * Protect a route by waiting out `isPending` before acting on `user` —
 * redirecting on `user: null` alone bounces signed-in visitors to sign-in on
 * every hard reload:
 *
 *   import { RedirectToSignIn } from "@/lib/auth/gates";
 *   const { user, isPending } = useCurrentUserState();
 *   if (isPending) return null;              // still resolving — don't redirect yet
 *   if (!user) return <RedirectToSignIn />;  // definitely signed out
 *
 * `authEnabled` is a module-level constant fixed at load, so the guarded hook
 * call keeps a stable hook order across every render of a given component.
 */
function offlineNow(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * A session request on a phone with almost no signal can hang instead of failing,
 * and a splash that waits on it never lifts. After this long the phone's remembered
 * user opens the book, and the live session takes over when it finally lands.
 */
const SESSION_PATIENCE_MS = 6000;

export function useCurrentUserState(): CurrentUserState {
  if (!authEnabled) return { user: DEV_USER, isPending: false };
  const { data, isPending } = authClient.useSession();
  const [waitedOut, setWaitedOut] = useState(false);
  useEffect(() => {
    if (!isPending) {
      setWaitedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setWaitedOut(true), SESSION_PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, [isPending]);
  const user = data?.user;
  const live: AppUser | null = user
    ? {
        id: user.id,
        displayName: user.name ?? null,
        primaryEmail: user.email ?? null,
        profileImageUrl: user.image ?? null,
        isDevFallback: false,
      }
    : null;
  if (!live && (offlineNow() || waitedOut)) {
    const remembered = readRememberedUser();
    if (remembered) return { user: { ...remembered, isDevFallback: false }, isPending: false };
  }
  return { user: live, isPending };
}

/**
 * Convenience view of `useCurrentUserState().user` for display (e.g.
 * `user?.displayName ?? "Guest"`). NOTE: `null` means *loading OR signed out* —
 * for redirects/guards use `useCurrentUserState()` and check `isPending`.
 */
export function useCurrentUser(): AppUser | null {
  return useCurrentUserState().user;
}
