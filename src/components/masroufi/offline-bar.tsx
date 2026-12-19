import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useMonth } from "@/lib/masroufi/month-store";
import { queuedExpenses, readSnapshotCache } from "@/lib/masroufi/offline";

function clockOf(at: number): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", { hour: "2-digit", minute: "2-digit" }).format(new Date(at));
  } catch {
    return "";
  }
}

/**
 * The phone has no network: say so once, and say how old the copy on the screen
 * is, so an old total never passes for a live one.
 */
export function OfflineBar() {
  const { year, month } = useMonth();
  const [offline, setOffline] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setOffline(!navigator.onLine);
      setAt(readSnapshotCache(year, month)?.at ?? null);
      setWaiting(queuedExpenses().length);
    };
    refresh();
    const onOffline = () => refresh();
    const onOnline = () => refresh();
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 5000);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(timer);
    };
  }, [year, month]);

  if (!offline) return null;

  return (
    <div className="mb-3 flex items-start gap-2 rounded-lg bg-warn/15 px-3 py-2 text-xs leading-5 text-fg">
      <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
      <p>
        مفيش نت —{" "}
        {at ? (
          <>
            بتشوف آخر نسخة من <span className="num">{clockOf(at)}</span>
          </>
        ) : (
          "لسه مفيش نسخة محفوظة على الجهاز"
        )}
        {waiting > 0 ? (
          <>
            {" "}
            · <span className="num font-semibold">{waiting}</span> مصروف مستني يتزامن
          </>
        ) : null}
      </p>
    </div>
  );
}
