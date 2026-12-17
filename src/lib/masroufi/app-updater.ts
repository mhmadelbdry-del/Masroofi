import { Capacitor, registerPlugin } from "@capacitor/core";

export type UpdateStatus = {
  currentVersionName: string;
  available: boolean;
  versionName?: string;
  apkSize?: number;
  notes?: string;
};

type AppUpdaterNative = {
  check(options: { interactive?: boolean }): Promise<UpdateStatus>;
};

const AppUpdaterPlugin = registerPlugin<AppUpdaterNative>("AppUpdater");

/** The button only exists where the shell that can install an update exists. */
export function updaterSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("AppUpdater");
}

/**
 * «تحقق من التحديث»: asks the shell right now, ignoring the once-every-six-hours
 * window of the automatic check. The shell shows the same update dialog the launch
 * check shows, so a newer version is never just a line of text here.
 */
export async function checkForUpdate(): Promise<UpdateStatus> {
  return AppUpdaterPlugin.check({ interactive: true });
}
