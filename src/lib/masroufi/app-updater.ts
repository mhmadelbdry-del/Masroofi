import { Capacitor, registerPlugin } from "@capacitor/core";

export type UpdateStatus = {
  currentVersionName: string;
  available: boolean;
  versionName?: string;
  apkSize?: number;
  notes?: string;
};

/** What the shell hands the page when it finds something newer than what is installed. */
export type UpdateOffer = {
  versionName: string;
  apkSize?: number;
  notes?: string;
  currentVersionName?: string;
};

type AppUpdaterNative = {
  check(options: { interactive?: boolean }): Promise<UpdateStatus>;
  /** «تحديث»: the shell downloads the APK and opens Android's installer. */
  accept(): Promise<void>;
  /** «تأجيل»: this version is never offered again. */
  decline(): Promise<void>;
  /** The page is up and listening: the shell stops waiting and hands over any offer. */
  ready(): Promise<void>;
  addListener(eventName: "update-available", listener: (offer: UpdateOffer) => void): Promise<{ remove: () => void }>;
};

const AppUpdaterPlugin = registerPlugin<AppUpdaterNative>("AppUpdater");

/**
 * The same offer can also arrive as a page event, which is how the shell reaches the
 * page when the check runs on its own (launch, resume, the background worker) and how
 * the offer is previewed off a phone.
 */
export const UPDATE_EVENT = "masroofi:update-available";

/** The button only exists where the shell that can install an update exists. */
export function updaterSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("AppUpdater");
}

/**
 * «تحقق من التحديث»: asks the shell right now, ignoring the minute the launch check
 * waits out. The answer is shown by the page's own update window, never by a system
 * dialog, so it wears the app's card, font and buttons.
 */
export async function checkForUpdate(): Promise<UpdateStatus> {
  return AppUpdaterPlugin.check({ interactive: true });
}

/**
 * Called once, as soon as the page is listening. Until this arrives the shell keeps
 * a fallback alive in case no page ever shows; this call cancels it, so a found
 * update can never be drawn twice.
 */
export async function markUpdaterReady(): Promise<void> {
  if (!updaterSupported()) return;
  try {
    await AppUpdaterPlugin.ready();
  } catch {
    // A shell that predates the handshake still shows the offer its own way; the
    // page must never fail because of it.
  }
}

export async function acceptUpdate(): Promise<void> {
  if (!updaterSupported()) return;
  try {
    await AppUpdaterPlugin.accept();
  } catch {
    // Nothing to do: the shell refused, so nothing was downloaded.
  }
}

export async function declineUpdate(): Promise<void> {
  if (!updaterSupported()) return;
  try {
    await AppUpdaterPlugin.decline();
  } catch {
    // The offer simply comes back next time.
  }
}

/** Listens for the shell's offer; returns the unsubscribe. */
export function onUpdateOffer(handler: (offer: UpdateOffer) => void): () => void {
  const offPage = () => undefined;
  if (!updaterSupported()) {
    const pageHandler = (event: Event) => handler((event as CustomEvent<UpdateOffer>).detail);
    window.addEventListener(UPDATE_EVENT, pageHandler);
    return () => window.removeEventListener(UPDATE_EVENT, pageHandler);
  }
  let listener: Promise<{ remove: () => void }> = Promise.resolve({ remove: () => undefined });
  try {
    listener = AppUpdaterPlugin.addListener("update-available", handler);
  } catch {
    // No bridge: the page event below is the whole channel.
  }
  const pageHandler = (event: Event) => handler((event as CustomEvent<UpdateOffer>).detail);
  window.addEventListener(UPDATE_EVENT, pageHandler);
  return () => {
    window.removeEventListener(UPDATE_EVENT, pageHandler);
    void listener.then((handle) => handle.remove()).catch(offPage);
  };
}
