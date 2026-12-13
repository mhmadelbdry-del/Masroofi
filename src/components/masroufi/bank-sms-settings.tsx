import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BankSms,
  bankSmsSupported,
  type BankSmsRecent,
  type BankSmsSender,
  type BankSmsStatus,
} from "@/lib/masroufi/bank-sms";
import { bankSmsRecordedKeys } from "@/lib/masroufi/queries";
import { formatMoney } from "@/lib/masroufi/format";
import type { Category } from "@/lib/masroufi/types";
import { readAppVersion } from "@/lib/masroufi/app-version";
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

/** «فترة القراءة»: how far back «افحص رسائلي» reads. The default is one month. */
const SCAN_PERIODS = [
  { value: "7", label: "آخر أسبوع", days: 7 },
  { value: "30", label: "آخر شهر", days: 30 },
  { value: "90", label: "آخر ٣ شهور", days: 90 },
  { value: "180", label: "آخر ٦ شهور", days: 180 },
  { value: "365", label: "آخر سنة", days: 365 },
];

/** What the phone did with the last bank message, in his words. */
const OUTCOMES: Record<string, string> = {
  saved: "اتسجلت وطلع الإشعار",
  duplicate: "وصلت قبل كده (مكررة)",
  sender: "المرسل مش في القائمة المسموح بها",
  old: "قديمة قبل التفعيل",
  unparsed: "وصلت بس مش عارفين نقرا منها مبلغ",
  off: "الميزة كانت متوقفة",
  failed: "حصل خطأ وإحنا بنقراها",
};
const outcomeText = (event?: BankSmsStatus["lastEvent"]) => {
  if (!event?.outcome) return "";
  const when = event.at ? new Date(event.at) : null;
  const clock = when ? new Intl.DateTimeFormat("ar-EG", { hour: "2-digit", minute: "2-digit" }).format(when) : "";
  const day = when ? new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short" }).format(when) : "";
  return [day, clock, event.sender, OUTCOMES[event.outcome] ?? event.outcome].filter(Boolean).join(" · ");
};

/** A phone timestamp as day, month, hour and minute. */
const clock = (at: number) =>
  new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
const money = (v: string | number) => formatMoney(Number(v));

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
  const [newestSms, setNewestSms] = useState<{ at?: number; sender?: string; preview?: string; parsed?: boolean; allowed?: boolean } | null>(null);
  // The app loads its screens from the deployed site, so a screen can be newer than
  // the APK that is installed. Native work is only offered when the APK has it.
  const [appCode, setAppCode] = useState(0);
  const [latestResult, setLatestResult] = useState<{ outcome: string; sender?: string; preview?: string; amount?: string; at?: number; kind?: "debit" | "credit" | "" } | null>(null);
  const [pickedSms, setPickedSms] = useState<{ at?: number; sender?: string; preview?: string; parsed?: boolean; kind?: "debit" | "credit" | "" } | null>(null);
  // The newest bank messages the phone read, and what the app already did with each.
  const [recent, setRecent] = useState<BankSmsRecent[]>([]);
  const [recorded, setRecorded] = useState<Set<string>>(new Set());
  const [queued, setQueued] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  // The read period is a preference on this phone: remembered per account, so the
  // next scan starts where he left it.
  const periodKey = `masroofi-bank-sms-period:${ownerKey}`;
  const [period, setPeriod] = useState(() => {
    try {
      return window.localStorage.getItem(periodKey) ?? "30";
    } catch {
      return "30";
    }
  });
  function choosePeriod(value: string) {
    setPeriod(value);
    try {
      window.localStorage.setItem(periodKey, value);
    } catch {
      /* storage unavailable: the choice just will not survive a restart */
    }
    toast.success("اتحفظ");
  }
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
    void readAppVersion().then((version) => setAppCode(version.native ? version.code : 0)).catch(() => setAppCode(0));
  }, []);

  // Which of the listed messages the app already recorded, and which are still waiting
  // in its queue. The phone only knows the message keys; the record lives here.
  useEffect(() => {
    if (recent.length === 0) return;
    let alive = true;
    const keys = recent.map((message) => message.key).filter(Boolean);
    void (async () => {
      try {
        const [found, waiting] = await Promise.all([
          bankSmsRecordedKeys({ data: { ownerKey, keys } }),
          BankSms.getPending({ ownerKey }).catch(() => ({ entries: [] })),
        ]);
        if (!alive) return;
        setRecorded(new Set(found.keys));
        setQueued(new Set((waiting.entries ?? []).map((entry) => entry.id)));
      } catch {
        if (!alive) return;
        setRecorded(new Set());
        setQueued(new Set());
      }
    })();
    return () => {
      alive = false;
    };
  }, [recent, ownerKey]);

  /** What the app did with one of those messages, in the same words the card uses. */
  function verdict(message: BankSmsRecent) {
    if (recorded.has(message.key)) return { label: "اتسجلت", tone: "text-primary" };
    if (queued.has(message.key)) return { label: "مكررة", tone: "text-subtle" };
    if (message.kind === "credit") return { label: "وارد", tone: "text-primary" };
    if (!message.amount) return { label: "مفيش مبلغ", tone: "text-danger" };
    return { label: "مش متسجلة", tone: "text-danger" };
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
    const chosenPeriod = SCAN_PERIODS.find((item) => item.value === period) ?? SCAN_PERIODS[1];
    try {
      const result = await BankSms.scanInbox({ days: chosenPeriod.days });
      setCandidates(result.senders);
      setScanned(result.scanned);
      setNewestSms(result.newest ?? null);
      setPickedSms(result.picked ?? null);
      setRecent(result.recent ?? []);
      await reload();
      setScannedOnce(true);
      if (result.senders.length === 0)
        setError(`مفيش رسائل شكلها عمليات بنك في ${chosenPeriod.label} على الجهاز.`);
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
  const sameOwner = !status.ownerKey || status.ownerKey === ownerKey;
  // Every tap on a sender is saved on the device right away: there is no save
  // button any more, so the list has to look after itself. Calls are chained so a
  // quick double tap cannot land out of order.
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  function persistSenders(next: string[]) {
    saveChain.current = saveChain.current
      .then(() =>
        BankSms.configure({
          ownerKey,
          senders: next,
          ...(status.captureModes?.includes("notifications") ? { captureMode, packages } : {}),
        }),
      )
      .then((result) => {
        if (typeof result?.saved === "number" && result.saved !== next.length)
          throw new Error(`الجهاز حفظ ${result.saved} من ${next.length} مرسل. جرّب تاني.`);
        setStatus((current) => ({ ...current, enabled: true, senders: next }));
        toast.success("اتحفظ");
      })
      .catch((e) => {
        setError(explain(e));
        void reload().catch(() => {});
      });
  }
  function toggle(address: string) {
    const next = selected.some((s) => s.toLowerCase() === address.toLowerCase())
      ? selected.filter((s) => s.toLowerCase() !== address.toLowerCase())
      : [...selected, address];
    setError("");
    if (next.length === 0) {
      setError("لازم مرسل واحد على الأقل. لو عايز توقف الميزة استخدم «إيقاف الميزة».");
      return;
    }
    setSelected(next);
    // Before the first start the start button carries the list; once it runs, the
    // list is saved the moment he taps it.
    if (status.enabled && sameOwner) persistSenders(next);
  }
  const chosen = selected.filter(Boolean);
  return (
    <section className="paper-card space-y-3 rounded-lg p-4" aria-label="رسائل البنك أو المحفظة">
      <h2 className="font-semibold">تسجيل مصروفات البنك أو المحفظة تلقائياً</h2>
      <p className="text-sm leading-6 text-muted">
        كل عملية تظهر لك بالسؤال «هل ترغب في تسجيلها؟»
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
          {sameOwner ? (
            <div className="space-y-2">
                <p className="text-xs leading-5 text-muted">
                  الضغط على «تشغيل» هو موافقتك على قراءة {captureMode==="notifications" ? "إشعارات التطبيقات المختارة" : "الرسائل الجديدة"} لتسجيل المصروفات تلقائياً.
                </p>
                <Button
                  className="w-full"
                  disabled={
                    busy ||
                    status.enabled ||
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
                      if (!(await BankSms.requestReadAccess()).granted)
                        throw new Error("لازم إذن قراءة الرسائل الأول. اضغط «امنح إذن قراءة الرسائل» وجرب تاني.");
                      const result = await BankSms.configure({ ownerKey, senders: list, ...(status.captureModes?.includes("notifications") ? {captureMode,packages} : {}) });
                      if (typeof result?.saved === "number" && result.saved !== list.length)
                        throw new Error(`الجهاز حفظ ${result.saved} من ${list.length} مرسل. جرّب تاني.`);
                      await BankSms.requestNotifications();
                      toast.success(`تم التفعيل على ${list.length} مرسل. كل عملية جديدة هتسألك عنها`);
                    })
                  }
                >
                  {busy ? "جارٍ التنفيذ…" : status.enabled ? "الميزة تعمل" : "تشغيل الميزة"}
                </Button>
            <Button
              variant="outline"
              className="w-full border-danger/50 text-danger hover:bg-danger/10"
              disabled={busy || !status.enabled}
              onClick={() => {
                if (
                  window.confirm(
                    "إيقاف الميزة وحذف العمليات غير المسجلة من الجهاز؟ المصروفات المسجلة في الدفتر لن تُحذف.",
                  )
                )
                  void run(() => BankSms.disable());
              }}
            >
              إيقاف الميزة
            </Button>
            </div>
          ) : null}
          {!status.readGranted ? (
            <div className="space-y-2 rounded-md border border-danger/40 p-3">
              <p className="text-sm text-danger">
                إذن قراءة الرسائل مرفوض — من غيره التطبيق مش قادر يقرا رسايل البنك على تليفونه.
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await BankSms.requestReadAccess();
                      if (!result.granted)
                        throw new Error(
                          "الإذن لسه مرفوض. لو أندرويد مبقاش بيسأل، اضغط «إعدادات التطبيق» وامنح «الرسائل» من هناك.",
                        );
                    })
                  }
                >
                  امنح إذن قراءة الرسائل
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void BankSms.openSettings()}>
                  إعدادات التطبيق
                </Button>
              </div>
            </div>
          ) : null}
          <p className="text-xs leading-5 text-subtle">
            التشخيص: إذن استقبال الرسائل {status.granted ? "ممنوح" : "غير ممنوح"} · إذن قراءة الرسائل{" "}
            {status.readGranted ? "ممنوح" : "غير ممنوح"}
            {scannedOnce ? ` · اتقرأ ${scanned.toLocaleString("ar-EG")} رسالة` : ""}
          </p>
          <Button
            variant="outline"
            className="w-full"
            disabled={busy || appCode < 38}
            onClick={() =>
              void run(async () => {
                // The processing rides on scanInbox, a method every installed build
                // already answers, instead of a brand new native method.
                const chosenPeriod = SCAN_PERIODS.find((item) => item.value === period) ?? SCAN_PERIODS[1];
                const result = await BankSms.scanInbox({ days: chosenPeriod.days, apply: true });
                setCandidates(result.senders);
                setScanned(result.scanned);
                setNewestSms(result.newest ?? null);
                setPickedSms(result.picked ?? null);
                setRecent(result.recent ?? []);
                setScannedOnce(true);
                setLatestResult(result.applied ?? { outcome: "stale" });
              })
            }
          >
            اقرأ آخر رسالة الآن
          </Button>
          {appCode > 0 && appCode < 38 ? (
            <p className="text-xs leading-5 text-danger">
              الزرار ده محتاج نسخة التطبيق ٣.١٥ أو أحدث. النسخة المثبتة عندك {appCode}.
            </p>
          ) : null}
          {scannedOnce && appCode > 0 && appCode < 39 ? (
            <p className="text-xs leading-5 text-muted">
              قائمة «آخر ١٠ رسائل بنك» محتاجة نسخة التطبيق ٣.١٧ أو أحدث. النسخة المثبتة عندك {appCode}.
            </p>
          ) : null}
          {latestResult ? (
            <p className="rounded-md bg-bg-warm/60 p-2 text-xs leading-5">
              النتيجة:{" "}
              {latestResult.outcome === "saved"
                ? `${latestResult.kind === "credit" ? "وارد" : "اتسجلت"}${latestResult.amount ? ` — ${money(latestResult.amount)} جنيه` : ""}${latestResult.sender ? ` من ${latestResult.sender}` : ""}`
                : latestResult.outcome === "duplicate"
                  ? "مكررة — اتسجلت قبل كده"
                  : latestResult.outcome === "unparsed"
                    ? "مفيش مبلغ مفهوم في الرسالة"
                    : latestResult.outcome === "old"
                      ? "قديمة قبل التفعيل"
                      : latestResult.outcome === "off"
                        ? "الميزة متوقفة — شغّلها الأول"
                        : latestResult.outcome === "none"
                          ? "مفيش رسالة من المرسلين المعلّمين"
                          : latestResult.outcome === "stale"
                            ? "النسخة المثبتة على التليفون أقدم من الموقع — نزّل آخر APK عشان الزرار ده يشتغل"
                            : latestResult.outcome}
            </p>
          ) : null}
          {scannedOnce && pickedSms?.at ? (
            <div className="space-y-1 rounded-md bg-bg-warm/60 p-2 text-xs leading-5">
              <p className="font-medium">
                آخر رسالة من {pickedSms.sender || "المرسلين المعلّمين"}:{" "}
                {new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(pickedSms.at))}
              </p>
              <p className="text-muted" dir="auto">«{(pickedSms.preview ?? "").slice(0, 60)}»</p>
              <p className={pickedSms.parsed ? "text-primary" : "text-danger"}>
                {pickedSms.parsed
                  ? pickedSms.kind === "credit"
                    ? "المبلغ مفهوم وهو وارد — هيتسجل كدخل، مش كمصروف"
                    : "المبلغ مفهوم — المفروض تتسجل وتطلع الإشعار"
                  : "مفيش مبلغ مفهوم في الرسالة (مشكلة في قراءة صيغة الرسالة)"}
              </p>
            </div>
          ) : null}
          {scannedOnce && !pickedSms?.at && newestSms?.at ? (
            <div className="space-y-1 rounded-md bg-bg-warm/60 p-2 text-xs leading-5">
              <p className="font-medium">
                أحدث رسالة في الجوال:{" "}
                {new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(newestSms.at))}
                {newestSms.sender ? ` · من ${newestSms.sender}` : ""}
              </p>
              <p className="text-muted" dir="auto">
                «{(newestSms.preview ?? "").slice(0, 60)}»
              </p>
              <p className={newestSms.parsed && newestSms.allowed ? "text-primary" : "text-danger"}>
                {!newestSms.allowed
                  ? "المرسل مش في القائمة المسموح بها"
                  : newestSms.parsed
                    ? "المرسل مسموح والمبلغ مفهوم — المفروض تتسجل وتطلع الإشعار"
                    : "المرسل مسموح، بس مفيش مبلغ مفهوم في الرسالة (دي مشكلة في قراءة صيغة الرسالة)"}
              </p>
            </div>
          ) : null}
          {recent.length ? (
            <div className="space-y-1.5 rounded-md bg-bg-warm/60 p-2 text-xs leading-5">
              <p className="font-medium">آخر {recent.length.toLocaleString("ar-EG")} رسائل بنك</p>
              <ul className="space-y-1.5">
                {recent.map((message) => {
                  const state = verdict(message);
                  return (
                    <li key={message.key || String(message.at)} className="border-t border-border/60 pt-1.5 first:border-0 first:pt-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="shrink-0 text-muted">{clock(message.at)}</span>
                        <span className={`shrink-0 font-medium ${state.tone}`}>{state.label}</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span dir="ltr" className="min-w-0 truncate text-subtle">{message.sender}</span>
                        {message.amount ? <span className="num shrink-0">{money(message.amount)} جنيه</span> : null}
                      </div>
                      <p dir="auto" className="break-words text-subtle">{message.preview.slice(0, 60)}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {status.lastEvent?.outcome ? (
            <p className="text-xs leading-5 text-subtle">آخر رسالة بنك: {outcomeText(status.lastEvent)}</p>
          ) : null}
          {status.storageWarning ? (
            <p role="alert" className="text-sm text-red-600">
              تعذر حفظ بعض العمليات. راجع مصروفاتك يدوياً.
            </p>
          ) : null}
          {!sameOwner ? (
            <p role="alert" className="text-sm text-red-600">
              الإعدادات مرتبطة بحساب آخر. أوقف الميزة وامسح الطابور قبل التفعيل هنا.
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
                  <p className="text-sm leading-6">مصاريف يقرأ إشعارات التطبيقات المختارة فقط، ولا يحفظ نصها.</p>
                  <fieldset className="max-h-48 space-y-2 overflow-y-auto"><legend className="text-sm font-medium">اختر التطبيقات المسموح بها فقط</legend>{status.notificationApps?.map(app=><label key={app.packageName} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={packages.includes(app.packageName)} onChange={e=>setPackages(e.target.checked?[...packages,app.packageName]:packages.filter(p=>p!==app.packageName))}/><span>{app.label}<span className="block break-all text-xs text-muted" dir="ltr">{app.packageName}</span></span></label>)}</fieldset>
                </> : null}
              </div> : null}

              {captureMode === "sms" ? (
                <div className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label>مرسلو العمليات</Label>
                    <Button type="button" variant="outline" size="sm" disabled={busy || scanning} onClick={() => void scan()}>
                      {scanning ? "جارٍ الفحص…" : "افحص رسائلي"}
                    </Button>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bank-scan-period">فترة القراءة</Label>
                    <InlineSelect
                      id="bank-scan-period"
                      value={period}
                      onChange={choosePeriod}
                      ariaLabel="فترة قراءة الرسائل"
                      options={SCAN_PERIODS.map((item) => ({ value: item.value, label: item.label }))}
                    />
                  </div>
                  <p className="text-xs leading-5 text-muted">
                    قم بتحديد رسائل البنك أو المحفظة المراد قراءتها وعدد الأشهر السابقة المراد فحصها
                    وتسجيلها
                  </p>
                  {scannedOnce ? (
                    <p className="text-xs text-muted">
                      اتراجع {scanned.toLocaleString("ar-EG")} رسالة، و{chosen.length} مرسل مختار.
                    </p>
                  ) : null}
                  {status.enabled && (status.senders?.length ?? 0) > 0 && !candidates.length ? (
                    <p className="rounded-md bg-primary-soft/40 p-2 text-xs leading-5">
                      محفوظ على الجهاز: {(status.senders ?? []).join("، ")}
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
                    مطابقة تامة، بدون نجمة. اتركه فاضياً لمعالجة التطبيقات المختارة فقط.
                  </p>
                </div>
              )}

            </>
          )}
        </>
      )}
      <p className="text-xs leading-5 text-muted">راجع المصروفات فالقراءة التلقائية قد تخطئ</p>
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </section>
  );
}
