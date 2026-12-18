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
let started = false;

export async function initializePushNotifications() {
  if (!Capacitor.isNativePlatform()) return;
  if (!Capacitor.isPluginAvailable("PushNotifications")) return;
  if (started) return;
  started = true;

  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");

    const permission = await PushNotifications.checkPermissions();
    let receive = permission.receive;
    if (receive === "prompt" || receive === "prompt-with-rationale") {
      receive = (await PushNotifications.requestPermissions()).receive;
    }
    if (receive !== "granted") return;

    await PushNotifications.addListener("registration", (token) => {
      void registerPushDevice({ data: { token: token.value, platform: "android" } }).catch((error) => {
        console.warn("[push] token not saved", error);
      });
    });
    await PushNotifications.addListener("registrationError", (error) => {
      console.warn("[push] registration failed", error);
    });
    // A notification that arrives while the app is open is already covered by the
    // in-app toast; tapping it only needs the app to come forward.
    await PushNotifications.addListener("pushNotificationReceived", () => {});

    await PushNotifications.register();
  } catch (error) {
    console.warn("[push] skipped", error);
  }
}
