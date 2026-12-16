import { Capacitor, registerPlugin } from "@capacitor/core";

type NativeAppInfo = {
  versionName: string;
  versionCode: number;
  packageName?: string;
  pushConfigured?: boolean;
};

const AppInfoNative = registerPlugin<{ get(): Promise<NativeAppInfo> }>("AppInfo");

export type AppVersion = { name: string; code: number; label: string; native: boolean };

/**
 * Whether this build carries Firebase settings. A build without them cannot get
 * a push token — and asking the native push plugin anyway crashes the app — so
 * everything push-related checks this first.
 */
export async function readPushConfigured(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("AppInfo")) return false;
  try {
    const info = await AppInfoNative.get();
    return info.pushConfigured === true;
  } catch {
    return false;
  }
}

/**
 * The installed APK's own version, straight from the package manager, so the
 * number in the app and the number of the build can never disagree. In a plain
 * browser there is no package to read, and the label says so instead of guessing.
 */
export async function readAppVersion(): Promise<AppVersion> {
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("AppInfo")) {
    try {
      const info = await AppInfoNative.get();
      const name = info.versionName || "";
      const code = Number(info.versionCode ?? 0);
      return { name, code, label: `${name} (${code})`, native: true };
    } catch {
      // Fall through to the browser label rather than showing a made-up number.
    }
  }
  return { name: "", code: 0, label: "web", native: false };
}
