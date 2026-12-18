import { Capacitor } from "@capacitor/core";
import { registerPushDevice } from "./queries";

/**
 * Registers this phone for household notifications.
 *
 * Two things keep this from repeating the 4.0/4.1 crash: the plugin is only
 * touched when Capacitor reports it as available (so a build without it, or the
 * web, does nothing at all), and every call is wrapped — the old failure threw on
 * the main thread from FirebaseMessaging with no default FirebaseApp, which a JS
 * try/catch cannot stop, so we never reach that path without the plugin present.
 * The caller runs this after the shell has painted.
 */
const TOKEN_KEY = "masroufi-push-token";
let started = false;
let waiter: ((token: string | null) => void) | null = null;

/** The token this phone last registered, if any. */
export function storedPushToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function keepToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* private mode: the server still has it, the screen just can't show it */
  }
}

function listenersReady(): boolean {
  return started;
}

async function attachListeners() {
  const { PushNotifications } = await import("@capacitor/push-notifications");
  await PushNotifications.addListener("registration", (token) => {
    keepToken(token.value);
    waiter?.(token.value);
    waiter = null;
    void registerPushDevice({ data: { token: token.value, platform: "android" } }).catch((error) => {
      console.warn("[push] token not saved", error);
    });
  });
  await PushNotifications.addListener("registrationError", (error) => {
    console.warn("[push] registration failed", error);
    waiter?.(null);
    waiter = null;
  });
  await PushNotifications.addListener("pushNotificationReceived", () => {});
  started = true;
}

export async function initializePushNotifications() {
  if (!Capacitor.isNativePlatform()) return;
  if (!Capacitor.isPluginAvailable("PushNotifications")) return;
  if (listenersReady()) return;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const permission = await PushNotifications.checkPermissions();
    let receive = permission.receive;
    if (receive === "prompt" || receive === "prompt-with-rationale") {
      receive = (await PushNotifications.requestPermissions()).receive;
    }
    if (receive !== "granted") return;
    await attachListeners();
    await PushNotifications.register();
  } catch (error) {
    console.warn("[push] skipped", error);
  }
}

/**
 * What the settings row calls: ask for the permission if it was never granted,
 * then wait for Firebase to hand over a token. Resolves with the token, or null
 * when this build/phone cannot register.
 */
export async function enablePushNotifications(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  if (!Capacitor.isPluginAvailable("PushNotifications")) return null;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let receive = (await PushNotifications.checkPermissions()).receive;
    if (receive === "prompt" || receive === "prompt-with-rationale") {
      receive = (await PushNotifications.requestPermissions()).receive;
    }
    if (receive !== "granted") return null;
    if (!listenersReady()) await attachListeners();
    const arrived = new Promise<string | null>((resolve) => {
      waiter = resolve;
      setTimeout(() => {
        if (waiter === resolve) {
          waiter = null;
          resolve(null);
        }
      }, 15000);
    });
    await PushNotifications.register();
    const token = await arrived;
    if (token) keepToken(token);
    return token;
  } catch (error) {
    console.warn("[push] enable failed", error);
    return null;
  }
}
