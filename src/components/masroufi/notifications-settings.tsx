import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { pushStatus } from "@/lib/masroufi/queries";
import { enablePushNotifications, initializePushNotifications, storedPushToken } from "@/lib/masroufi/push-client";
import { Button } from "@/components/ui/button";

type State = "checking" | "connected" | "off";

/**
 * The honest answer to "will a notification reach this phone?": a row in
 * push_devices for the token this phone holds, not just a granted permission.
 */
export function NotificationsSettings() {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState(0);

  const check = async (token: string | null) => {
    try {
      const result = await pushStatus({ data: token ? { token } : {} });
      setDevices(result.devices);
      setState(result.registered ? "connected" : "off");
    } catch {
      setState("off");
    }
  };

  useEffect(() => {
    const token = storedPushToken();
    void check(token);
    // A first launch registers in the background; look again once it has had time.
    const timer = setTimeout(() => void check(storedPushToken()), 6000);
    return () => clearTimeout(timer);
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const token = await enablePushNotifications();
      if (!token) {
        await initializePushNotifications();
        await check(storedPushToken());
        return;
      }
      await check(token);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="paper-card rounded-lg p-4">
      <div className="flex items-center gap-2">
        {state === "connected" ? (
          <Bell className="size-5 text-primary" />
        ) : (
          <BellOff className="size-5 text-subtle" />
        )}
        <div className="min-w-0">
          <h2 className="font-semibold">الإشعارات</h2>
          <p className="mt-1 text-sm text-muted">
            {state === "checking"
              ? "بنتأكد إن الإشعارات واصلة للجهاز ده…"
              : state === "connected"
                ? "الإشعارات: متصلة — هيجيلك تنبيه لما حد في البيت يسجّل مصروف."
                : "الإشعارات: مش متصلة على الجهاز ده."}
          </p>
          {state === "connected" && devices > 1 ? (
            <p className="mt-1 text-xs text-subtle">متصلة على {devices} أجهزة في البيت.</p>
          ) : null}
        </div>
      </div>
      {state === "off" ? (
        <Button className="mt-3 w-full" variant="secondary" disabled={busy} onClick={() => void enable()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {busy ? "بنفعّل…" : "فعّل الإشعارات"}
        </Button>
      ) : null}
    </section>
  );
}
