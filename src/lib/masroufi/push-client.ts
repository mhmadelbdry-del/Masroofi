import { Capacitor } from "@capacitor/core";

/**
 * Push notifications are off in this build on purpose.
 *
 * @capacitor/push-notifications is not part of the APK: its Android `register()`
 * calls FirebaseMessaging.getInstance() with no guard, and a build without
 * google-services.json has no default FirebaseApp — that throws on the main
 * thread and kills the process (it is what closed the app right after login in
 * 4.0/4.1). A JS try/catch cannot stop a native crash, so the plugin is gone.
 *
 * To turn push back on: register an Android app with the package
 * com.masareefy.app in the Firebase project, drop the new google-services.json
 * in android/app/, re-add @capacitor/push-notifications, restore the
 * registration here (register → on "registration" send the token to
 * registerPushDevice), and rebuild.
 */
export async function initializePushNotifications() {
  if (!Capacitor.isNativePlatform()) return;
  // The plugin is absent from this build, so this is false and nothing native runs.
  if (!Capacitor.isPluginAvailable("PushNotifications")) return;
  console.info("[push] PushNotifications plugin present but registration is disabled in this build");
}
