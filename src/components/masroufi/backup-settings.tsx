import { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportBackup } from "@/lib/masroufi/queries";
import { saveBackupFile } from "@/lib/masroufi/backup";
import { cairoParts } from "@/lib/masroufi/format";

/** «صدّر نسخة»: every expense of the household as a CSV file he keeps. */
export function BackupSettings() {
  const [busy, setBusy] = useState(false);

  async function exportCsv() {
    setBusy(true);
    try {
      const csv = await exportBackup();
      const today = cairoParts();
      const name = `masareefy-${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}.csv`;
      const where = await saveBackupFile(name, csv);
      toast.success(where === "phone" ? "الملف اتحفظ في التنزيلات › مصاريفي" : "الملف اتنزّل");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تصدير النسخة");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="paper-card space-y-3 rounded-lg p-4">
      <div>
        <h2 className="font-semibold">النسخ الاحتياطي</h2>
        <p className="mt-1 text-xs leading-6 text-muted">
          ملف CSV فيه كل المصروفات: التاريخ، الفئة، البيان، المبلغ، مين سجّله. بيفتح على Excel وأي برنامج جداول،
          وبيتحفظ في مجلد التنزيلات على التليفون.
        </p>
      </div>
      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void exportCsv()}>
        <Download aria-hidden className="size-4" />
        {busy ? "جارٍ التصدير…" : "صدّر نسخة (CSV)"}
      </Button>
    </section>
  );
}
