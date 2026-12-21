import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  acceptUpdate,
  declineUpdate,
  markUpdaterReady,
  onUpdateOffer,
  type UpdateOffer as Offer,
} from "@/lib/masroufi/app-updater";

/**
 * The update offer, drawn by the page instead of the system: same card, corners,
 * font and dark mode as every other window in the app, with the primary green
 * «تحديث» and an outline «تأجيل». The shell only reports the version it found and
 * does the download when this window says yes.
 */
export function UpdateOffer() {
  const [offer, setOffer] = useState<Offer | null>(null);

  // Listen first, then tell the shell the page is up: it cancels its fallback and
  // hands over anything it found while the page was still loading.
  useEffect(() => {
    const off = onUpdateOffer(setOffer);
    void markUpdaterReady();
    return off;
  }, []);

  const size = offer?.apkSize ? Math.max(1, Math.round(offer.apkSize / (1024 * 1024))) : null;
  const lines = offer
    ? [
        `النسخة ${offer.versionName}${size ? ` — ${size} ميجا` : ""}`,
        `عندك دلوقتي ${offer.currentVersionName || "نسخة أقدم"}.`,
      ]
    : [];

  const later = () => {
    setOffer(null);
    void declineUpdate();
  };

  return (
    <Dialog open={Boolean(offer)} onOpenChange={(open) => (open ? null : later())}>
      <DialogContent title="هناك نسخة أحدث متوفرة">
        {lines.map((line) => (
          <p key={line} className="text-sm leading-6 text-fg">
            {line}
          </p>
        ))}
        {offer?.notes ? (
          <div className="mt-3 rounded-md bg-bg-warm p-3">
            <p className="mb-1 text-xs font-semibold text-muted">الجديد في النسخة</p>
            <p className="text-sm leading-6 text-fg">{offer.notes}</p>
          </div>
        ) : null}
        <div className="mt-5 flex gap-2">
          <Button
            className="flex-1"
            onClick={() => {
              setOffer(null);
              void acceptUpdate();
            }}
          >
            تحديث
          </Button>
          <Button className="flex-1" variant="outline" onClick={later}>
            تأجيل
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
