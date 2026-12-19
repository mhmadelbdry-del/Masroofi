import { Capacitor, registerPlugin } from "@capacitor/core";

type BackupBridge = {
  save(options: { filename: string; content: string }): Promise<{ uri: string }>;
};

const Backup = registerPlugin<BackupBridge>("Backup");

/**
 * Hands the file to the phone's Downloads folder when the app is installed, and
 * falls back to a normal download in the browser.
 */
export async function saveBackupFile(filename: string, content: string): Promise<"phone" | "browser"> {
  if (Capacitor.isPluginAvailable("Backup")) {
    await Backup.save({ filename, content });
    return "phone";
  }
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "browser";
}
