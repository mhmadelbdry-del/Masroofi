import { useEffect, useState } from "react";
import { AlertTriangle, WifiOff } from "lucide-react";
import { useMonth } from "@/lib/masroufi/month-store";
import { pendingExpenses, readSnapshotCache, refusedExpenses, retryAllRefused } from "@/lib/masroufi/offline";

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
  const [refused, setRefused] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setOffline(!navigator.onLine);
      setAt(readSnapshotCache(year, month)?.at ?? null);
      setWaiting(pendingExpenses().length);
      setRefused(refusedExpenses().length);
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

  if (!offline && refused === 0) return null;

  if (!offline) {
    // A refused expense is on the phone but not in the book: say so, and let him retry.
    return (
      <div className="mb-3 flex items-start gap-2 rounded-lg bg-warn/15 px-3 py-2 text-xs leading-5 text-fg">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
        <p className="flex-1">
          <span className="num font-semibold">{refused}</span>{" "}
          {refused === 1
            ? "مصروف محتاج مراجعة — السيرفر رفضه، ومش محسوب في الشهر."
            : "مصروفات محتاجة مراجعة — السيرفر رفضها، ومش محسوبة في الشهر."}
        </p>
        <button
          type="button"
          onClick={() => {
            retryAllRefused();
            setRefused(0);
          }}
          className="shrink-0 rounded-full bg-bg-warm px-2.5 py-1 font-medium text-fg"
        >
          جرّب تاني
        </button>
      </div>
    );
  }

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
