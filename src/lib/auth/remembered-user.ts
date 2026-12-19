import { clearOfflineData, offlineOwner } from "@/lib/masroufi/offline";

/**
 * The last person this phone saw signed in, and the offline copy kept for them.
 *
 * Offline there is no session to check, so the app opens on this person's book
 * instead of a sign-in screen that cannot work without a network. The record is
 * only honoured while the offline copy on the phone is theirs too, and signing out
 * removes both — a phone that changes hands must not open on the last one's money.
 */
const REMEMBERED_KEY = "masareefy:last-user";

export type RememberedUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
};

export function readRememberedUser(): RememberedUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(REMEMBERED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedUser> | null;
    if (!parsed || typeof parsed.id !== "string") return null;
    // Only the person whose offline copy is on this phone.
    if (offlineOwner() !== parsed.id) return null;
    return {
      id: parsed.id,
      displayName: typeof parsed.displayName === "string" ? parsed.displayName : null,
      primaryEmail: typeof parsed.primaryEmail === "string" ? parsed.primaryEmail : null,
      profileImageUrl: typeof parsed.profileImageUrl === "string" ? parsed.profileImageUrl : null,
    };
  } catch {
    return null;
  }
}

export function rememberUser(user: RememberedUser | null) {
  if (typeof window === "undefined") return;
  try {
    if (!user) window.localStorage.removeItem(REMEMBERED_KEY);
    else window.localStorage.setItem(REMEMBERED_KEY, JSON.stringify(user));
  } catch {
    // A full or blocked store only costs the offline shortcut, never the session.
  }
}

/** Signing out: the phone forgets who was here, and everything kept for them. */
export function forgetSignedInUser() {
  rememberUser(null);
  clearOfflineData();
}
