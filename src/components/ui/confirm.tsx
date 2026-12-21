import { useEffect, useState } from "react";
import { Button } from "./button";
import { Dialog, DialogContent } from "./dialog";

export type ConfirmRequest = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** A destructive answer (delete, leave, revoke) wears the danger button. */
  danger?: boolean;
};

type Pending = ConfirmRequest & { resolve: (ok: boolean) => void };

let show: ((request: Pending) => void) | null = null;

/**
 * The app's own yes/no window. It replaces the browser's white `window.confirm`
 * sheet, which never took the app's colours, font or dark mode, so every question
 * looks like the rest of the app. Outside the shell it falls back to the browser.
 */
export function confirmAction(request: ConfirmRequest): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) {
      resolve(typeof window === "undefined" ? false : window.confirm(request.message ?? request.title));
      return;
    }
    show({ ...request, resolve });
  });
}

/** Mounted once in the shell, so every screen can ask. */
export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    show = (request) => setPending(request);
    return () => {
      show = null;
    };
  }, []);

  const answer = (ok: boolean) => {
    const request = pending;
    setPending(null);
    request?.resolve(ok);
  };

  return (
    <Dialog open={Boolean(pending)} onOpenChange={(open) => (open ? null : answer(false))}>
      <DialogContent title={pending?.title ?? ""}>
        {pending?.message ? <p className="text-sm leading-6 text-muted">{pending.message}</p> : null}
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" variant={pending?.danger ? "danger" : "default"} onClick={() => answer(true)}>
            {pending?.confirmLabel ?? "تمام"}
          </Button>
          <Button className="flex-1" variant="outline" onClick={() => answer(false)}>
            {pending?.cancelLabel ?? "إلغاء"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
