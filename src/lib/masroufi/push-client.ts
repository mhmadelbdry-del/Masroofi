/**
 * Push notifications are off in the Android build until it ships a
 * google-services.json: without that file Firebase is never initialized, and the
 * native push plugin cannot be part of the APK. The call sites stay as they are.
 */
export async function initializePushNotifications() {
  return;
}
