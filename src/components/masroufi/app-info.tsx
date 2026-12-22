import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { APP_CREDIT, APP_EMAIL } from "@/lib/app-version";
import { readAppVersion } from "@/lib/masroufi/app-version";
import { checkForUpdate, UPDATE_EVENT, updaterSupported } from "@/lib/masroufi/app-updater";

type CheckState = "idle" | "checking" | "current" | "offline";

export function AppInfo() {
  const [version, setVersion] = useState<string>("");
  const [state, setState] = useState<CheckState>("idle");
  const [canCheck, setCanCheck] = useState(false);

  useEffect(() => {
    let alive = true;
    void readAppVersion().then((value) => {
      if (alive) setVersion(value.label);
    });
    setCanCheck(updaterSupported());
    return () => {
      alive = false;
    };
  }, []);

  async function runCheck() {
    if (state === "checking") return;
    setState("checking");
    try {
      const result = await checkForUpdate();
      if (result.available && result.versionName) {
        // The offer is the app's own window, raised by the same event the shell uses
        // when it finds a version on its own.
        window.dispatchEvent(
          new CustomEvent(UPDATE_EVENT, {
            detail: {
              versionName: result.versionName,
              apkSize: result.apkSize,
              notes: result.notes,
              currentVersionName: result.currentVersionName,
            },
          }),
        );
        setState("idle");
      } else {
        setState("current");
      }
    } catch {
      setState("offline");
    }
  }

  return (
    <footer className="space-y-1 pt-2 pb-4 text-center text-xs text-muted" aria-label="معلومات التطبيق">
      {/* The version and «تحقق من التحديث» share one row, above the credit and the
          email. The row never wraps: both sides shrink and the button keeps its icon. */}
      <div className="flex items-center justify-center gap-2 whitespace-nowrap">
        <p className="min-w-0">
          الإصدار{" "}
          <span dir="ltr" className="num">
            {version || "…"}
          </span>
        </p>
        {canCheck ? (
          <button
            type="button"
            onClick={() => void runCheck()}
            disabled={state === "checking"}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-2 font-medium text-primary underline underline-offset-2 disabled:opacity-60 disabled:no-underline"
          >
            <RefreshCw aria-hidden className={"size-3.5" + (state === "checking" ? " animate-spin" : "")} />
            {state === "checking" ? "جاري البحث عن تحديث" : "تحقق من التحديث"}
          </button>
        ) : null}
      </div>
      {state === "current" ? <p className="text-primary">عندك أحدث نسخة</p> : null}
      {state === "offline" ? <p className="text-danger">مفيش نت دلوقتي، جرّب تاني بعدين</p> : null}
      <p dir="ltr">{APP_CREDIT}</p>
      <p>
        <a
          href={`mailto:${APP_EMAIL}`}
          dir="ltr"
          className="num inline-flex min-h-9 items-center rounded-md px-2 text-primary underline underline-offset-2"
        >
          {APP_EMAIL}
        </a>
      </p>
    </footer>
  );
}
