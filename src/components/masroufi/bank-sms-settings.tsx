import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  BankSms,
  bankSmsSupported,
  type BankSmsSender,
  type BankSmsStatus,
} from "@/lib/masroufi/bank-sms";
import type { Category } from "@/lib/masroufi/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineSelect } from "@/components/ui/inline-select";
import { Label } from "@/components/ui/label";

/** Turns the plugin's short codes into the reason he can act on. */
const REASONS: Record<string, string> = {
  SMS_PERMISSION: "أندرويد ما منحش إذن استقبال الرسائل، فالميزة ما اشتغلتش. امنحه من إعدادات أندرويد وجرب تاني.",
  NO_SENDERS: "اختار مرسل واحد على الأقل من نتيجة المسح قبل التفعيل.",
  TOO_MANY_SENDERS: "أقصى عدد مرسلين ٢٠.",
  BAD_OWNER: "مش عارفين نربط التفعيل بحسابك. سجّل خروج وادخل تاني وجرب.",
  BAD_CATEGORY: "الفئة المرسلة غير صالحة.",
  BAD_SENDER: "اسم مرسل غير صالح: لازم يكون زي ما هو مكتوب في الرسالة، من غير نجمة، وأقل من ٤٠ حرف.",
  STORE_FAILED: "تعذر حفظ الإعدادات على الجهاز. لو فيه عمليات معلقة لحساب تاني، أوقف الميزة وامسح الطابور الأول.",
};
function explain(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  for (const code of Object.keys(REASONS)) if (message.includes(code)) return REASONS[code];
  return message || "تعذر إتمام العملية";
}

export function BankSmsSettings({
  ownerKey,
}: {
  ownerKey: string;
  categories?: Category[];
  onSynced?: () => unknown;
}) {
  const [supported, setSupported] = useState(false);
  const [status, setStatus] = useState<BankSmsStatus>({});
  const [captureMode, setCaptureMode] = useState<"sms" | "notifications">("sms");
  const [packages, setPackages] = useState<string[]>([]);
  const [senderFilter, setSenderFilter] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [candidates, setCandidates] = useState<BankSmsSender[]>([]);
  const [scanned, setScanned] = useState(0);
  const [scannedOnce, setScannedOnce] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  async function reload() {
    const next = await BankSms.getStatus();
    setStatus(next);
    if (next.ownerKey === ownerKey) {
      setCaptureMode(next.captureMode ?? "sms");
      setPackages(next.packages ?? []);
      setSelected(next.senders ?? []);
      setSenderFilter((next.senders ?? []).join(", "));
    }
  }
  useEffect(() => {
    const available = bankSmsSupported();
    setSupported(available);
    if (available) void reload().catch(() => setError("تعذر قراءة إعدادات الرسائل"));
  }, [ownerKey]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  async function scan() {
    setScanning(true);
    setError("");
    try {
      const result = await BankSms.scanInbox();
      setCandidates(result.senders);
      setScanned(result.scanned);
      setScannedOnce(true);
      if (result.senders.length === 0) setError("مفيش رسائل شكلها عمليات بنك في آخر سنة على الجهاز.");
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      setError(
        message.includes("SMS_READ_DENIED")
          ? "محتاجين إذن قراءة الرسائل علشان نعرف المرسلين. تقدر تمنحه من إعدادات أندرويد."
          : "تعذر مسح الرسائل على الجهاز.",
      );
    } finally {
      setScanning(false);
    }
  }
  function toggle(address: string) {
    setSelected((current) =>
      current.some((s) => s.toLowerCase() === address.toLowerCase())
        ? current.filter((s) => s.toLowerCase() !== address.toLowerCase())
        : [...current, address],
    );
  }
  const sameOwner = !status.ownerKey || status.ownerKey === ownerKey;
  const chosen = selected.filter(Boolean);
  return (
    <section className="paper-card space-y-3 rounded-lg p-4" aria-label="رسائل البنك أو المحفظة">
      <h2 className="font-semibold">تسجيل مصروفات البنك أو المحفظة تلقائياً</h2>
      <p className="text-sm leading-6 text-muted">
        للرسائل أو الإشعارات الجديدة من المصادر التي تختارها، بالجنيه المصري فقط. نتجاهل أكواد التحقق
        والإيداعات والتحويلات والسحب وشحن المحفظة. كل عملية تظهر لك بالسؤال «تسجّلها؟» وأنت تكتب اسم
        المصروف وتختار فئته.
      </p>
      {!supported ? (
        <p className="rounded-md bg-primary-soft p-3 text-sm text-primary">
          متاح في نسخة أندرويد التي تتضمن إضافة رسائل البنك أو المحفظة، وليس في المتصفح أو الآيفون.
        </p>
      ) : (
        <>
          <p role="status" className="text-sm">
            الحالة: {status.enabled ? (status.granted ? "مفعّل" : status.captureMode==="notifications" ? "إذن الإشعارات غير متاح" : "إذن الرسائل غير متاح") : "متوقف"}{" "}
            · عمليات تنتظر المزامنة: {status.pending ?? 0}
          </p>
          {status.storageWarning ? (
            <p role="alert" className="text-sm text-red-600">
              تعذر حفظ بعض العمليات أو امتلأ طابور الجهاز. راجع مصروفاتك يدوياً. لا يتم حذف العمليات
              القديمة تلقائياً.
            </p>
          ) : null}
          {!sameOwner ? (
            <p role="alert" className="text-sm text-red-600">
              الإعدادات مرتبطة بحساب أو أسرة أخرى. ارجع للحساب السابق لمزامنة العمليات، أو أوقف
              الميزة وامسح الطابور قبل إعادة تفعيلها هنا.
            </p>
          ) : (
            <>
              {status.captureModes?.includes("notifications") ? <div className="space-y-2 rounded-md border border-border p-3">
                <Label htmlFor="bank-capture-mode">طريقة التقاط الرسائل الجديدة</Label>
                <InlineSelect
                  id="bank-capture-mode"
                  value={captureMode}
                  onChange={(value) => setCaptureMode(value as "sms" | "notifications")}
                  listClassName="max-h-40"
                  options={[
                    { value: "sms", label: "استقبال SMS بالإذن المخصص" },
                    { value: "notifications", label: "إشعارات التطبيقات المحددة" },
                  ]}
                />
                {captureMode==="notifications" ? <>
                  <p className="text-sm leading-6">إذن أندرويد يمنح وصولاً واسعاً للإشعارات، لكن مصاريف يعالج فقط التطبيقات التي تحددها هنا للبحث عن مصروف مالي واضح. لا يحفظ نص الإشعار أو أكواد التحقق ولا يقرأ سجل الإشعارات القديم. المحتوى المخفي أو غير المدعوم قد لا يُقرأ. لا تتجاوز تحذير حماية أو حظر تثبيت؛ إذن الإشعارات لا يضمن قبول التطبيق.</p>
                  <fieldset className="max-h-48 space-y-2 overflow-y-auto"><legend className="text-sm font-medium">اختر التطبيقات المسموح بها فقط</legend>{status.notificationApps?.map(app=><label key={app.packageName} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={packages.includes(app.packageName)} onChange={e=>setPackages(e.target.checked?[...packages,app.packageName]:packages.filter(p=>p!==app.packageName))}/><span>{app.label}<span className="block break-all text-xs text-muted" dir="ltr">{app.packageName}</span></span></label>)}</fieldset>
                </> : null}
              </div> : null}

              {captureMode === "sms" ? (
                <div className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label>مرسلو العمليات</Label>
                    <Button type="button" variant="outline" size="sm" disabled={busy || scanning} onClick={() => void scan()}>
                      {scanning ? "جارٍ المسح…" : scannedOnce ? "امسح تاني" : "امسح رسائلي"}
                    </Button>
                  </div>
                  <p className="text-xs leading-5 text-muted">
                    نقرأ آخر سنة من الرسائل على الجهاز فقط، ونجمّعها بالمرسل، ونرتّب اللي رسائله شكلها
                    عمليات بنك أو محفظة. مفيش رسالة بتطلع من الموبايل.
                  </p>
                  {scannedOnce ? (
                    <p className="text-xs text-muted">
                      اتراجع {scanned.toLocaleString("ar-EG")} رسالة، و{chosen.length} مرسل مختار.
                    </p>
                  ) : null}
                  {candidates.length ? (
                    <ul className="space-y-1.5">
                      {candidates.map((candidate) => {
                        const on = chosen.some((s) => s.toLowerCase() === candidate.address.toLowerCase());
                        return (
                          <li key={candidate.address}>
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => toggle(candidate.address)}
                              className={`flex w-full items-start gap-2 rounded-md border px-3 py-2 text-right ${on ? "border-primary bg-primary-soft/40" : "border-border"}`}
                            >
                              <span
                                aria-hidden
                                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-xs ${on ? "border-primary bg-primary text-primary-fg" : "border-border-strong text-transparent"}`}
                              >
                                ✓
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-baseline justify-between gap-2">
                                  <span className="truncate font-medium" dir="ltr">{candidate.address}</span>
                                  <span className="shrink-0 text-xs text-muted">
                                    {candidate.count.toLocaleString("ar-EG")} رسالة
                                  </span>
                                </span>
                                {candidate.sample ? (
                                  <span dir="auto" className="mt-0.5 block truncate text-xs text-subtle">{candidate.sample}</span>
                                ) : null}
                                {candidate.amount ? (
                                  <span className="mt-0.5 block text-xs text-primary">
                                    آخر عملية: {Number(candidate.amount).toLocaleString("ar-EG", { maximumFractionDigits: 2 })} جنيه
                                    {candidate.merchant ? ` · ${candidate.merchant}` : ""}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="bank-senders">تصفية باسم المرسل أو عنوان الإشعار (اختياري)</Label>
                  <Input
                    id="bank-senders"
                    value={senderFilter}
                    onChange={(e) => setSenderFilter(e.target.value)}
                    placeholder="اسم المرسل بالضبط، وافصل بين الأسماء بفاصلة"
                  />
                  <p className="text-xs text-muted">
                    مطابقة تامة فقط، بدون نجمة. يمكنك تركه فارغاً لمعالجة المصروفات من التطبيقات المختارة فقط. اسم المرسل ليس ضماناً لأصالة المحتوى.
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2 text-sm leading-6">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-1 size-4"
                />
                <span>
                  أوافق على قراءة {captureMode==="notifications" ? "إشعارات التطبيقات المختارة الجديدة" : "الرسائل الجديدة"} على الجهاز، وتسجيل اسم البنك والمبلغ فقط، وسؤالي عن كل عملية. عند التسجيل تُرسل قيمة العملية وتاريخها والفئة والاسم الذي أكتبه ومعرّف منع التكرار
                  إلى دفتر الأسرة، فتظهر لأعضاء الأسرة. لا يُرسل نص الرسالة أو بيانات البطاقة.
                </span>
              </label>
              <Button
                className="w-full"
                disabled={
                  busy ||
                  !consent ||
                  (captureMode === "notifications" ? packages.length === 0 : chosen.length === 0)
                }
                onClick={() =>
                  void run(async () => {
                    const list = captureMode === "sms"
                      ? chosen
                      : [...new Set(senderFilter.split(/[,،\n]/).map((s) => s.trim()).filter(Boolean))];
                    if (captureMode === "sms" && list.length === 0)
                      throw new Error("اختار مرسل واحد على الأقل من نتيجة المسح");
                    if (list.length > 20 || list.some((s) => s.length > 40 || s.includes("*")))
                      throw new Error("أسماء المرسلين غير صالحة");
                    if (!(await BankSms.requestAccess({captureMode})).granted)
                      throw new Error(
                        captureMode==="notifications" ? "افتح إعدادات الوصول للإشعارات، ثم ارجع واضغط التفعيل مرة أخرى إن وافقت. لا تتجاوز إعداداً محظوراً." : "لم يتم منح إذن استقبال الرسائل. يمكنك منحه من إعدادات أندرويد",
                      );
                    const result = await BankSms.configure({ ownerKey, senders: list, ...(status.captureModes?.includes("notifications") ? {captureMode,packages} : {}) });
                    if (typeof result?.saved === "number" && result.saved !== list.length)
                      throw new Error(`الجهاز حفظ ${result.saved} من ${list.length} مرسل. جرّب تاني.`);
                    await BankSms.requestNotifications();
                    toast.success(`تم التفعيل على ${list.length} مرسل. كل عملية جديدة هتسألك عنها`);
                  })
                }
              >
                {busy ? "جارٍ التنفيذ…" : status.enabled ? "حفظ التعديلات" : "فعّل التسجيل التلقائي"}
              </Button>
            </>
          )}
          {status.enabled || status.pending ? (
            <Button
              variant="outline"
              className="w-full"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "إيقاف الميزة وحذف العمليات غير المسجلة من الجهاز؟ المصروفات المسجلة في الدفتر لن تُحذف.",
                  )
                )
                  void run(() => BankSms.disable());
              }}
            >
              إيقاف الميزة ومسح الطابور المحلي
            </Button>
          ) : null}
        </>
      )}
      <p className="text-xs leading-5 text-muted">
        تُحفظ العمليات على الجهاز في الخلفية وتظهر لك عند فتح التطبيق. الإشعار اختياري ولا يعرض نص
        الرسالة. الإيقاف الإجباري أو قيود الجهاز قد تمنع الاستقبال. راجع المصروفات، فالقراءة التلقائية
        قد تخطئ.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </section>
  );
}
