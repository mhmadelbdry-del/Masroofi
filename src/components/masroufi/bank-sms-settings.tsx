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
  // The installed build, shown in «تفاصيل» so a report can be read without guessing.
  const [appLabel, setAppLabel] = useState("—");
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
    void readAppVersion()
      .then((version) => {
        setAppCode(version.native ? version.code : 0);
        setAppLabel(version.label);
      })
      .catch(() => setAppCode(0));
  }, []);

  // Which of the listed messages the app already recorded, and which are still waiting
  // in its queue. The phone only knows the message keys; the record lives here.
  useEffect(() => {
    if (recent.length === 0) return;
    let alive = true;
    const entries = recent
      .filter((message) => message.key)
      .map((message) => ({
        key: message.key,
        amount: message.amount ? Number(message.amount) : undefined,
        occurredAt: message.at ? new Date(message.at).toISOString() : undefined,
      }));
    void (async () => {
      try {
        const [found, waiting] = await Promise.all([
          bankSmsRecordedKeys({ data: { ownerKey, entries } }),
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
    // Nothing arrives while the receiver permission is off, so «مش متسجلة» would
    // blame the message for a permission the app does not have.
    if (!status.granted) return { label: "الاستقبال مقفول", tone: "text-subtle" };
    return { label: "مش متسجلة", tone: "text-danger" };
  }

  useEffect(() => {
    const available = bankSmsSupported();
    setSupported(available);
    if (available) void reload().catch(() => setError("تعذر قراءة إعدادات الرسائل"));
  }, [ownerKey]);

  // The permissions live in Android settings, not in this screen: he can grant them
  // there and come straight back. Re-read the status every time the app is shown
  // again, so «غير ممنوح» is never a reading from before he granted it.
  useEffect(() => {
    if (!supported) return;
    const refresh = () => {
      void reload().catch(() => {});
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, [supported, ownerKey]);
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
  const addresses = (candidates.length ? candidates.map((candidate) => candidate.address) : (status.senders ?? []))
    .filter((address, index, all) => all.findIndex((other) => other.toLowerCase() === address.toLowerCase()) === index);
  const isOn = (address: string) => chosen.some((picked) => picked.toLowerCase() === address.toLowerCase());

  /** «تشغيل»: the tap is his consent to read the messages and record them. */
  function start() {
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
      toast.success(`تم التفعيل على ${list.length} مرسل`);
    });
  }
  function stop() {
    if (window.confirm("إيقاف الميزة وحذف العمليات غير المسجلة من الجهاز؟ المصروفات المسجلة في الدفتر لن تُحذف."))
      void run(() => BankSms.disable());
  }
  /** «اقرأ آخر رسالة الآن»: runs the newest message through the same rules. Never notifies. */
  function readLatest() {
    void run(async () => {
      const chosenPeriod = SCAN_PERIODS.find((item) => item.value === period) ?? SCAN_PERIODS[1];
      const result = await BankSms.scanInbox({ days: chosenPeriod.days, apply: true });
      setCandidates(result.senders);
      setScanned(result.scanned);
      setNewestSms(result.newest ?? null);
      setPickedSms(result.picked ?? null);
      setRecent(result.recent ?? []);
      setScannedOnce(true);
      setLatestResult(result.applied ?? { outcome: "stale" });
    });
  }

  return (
    <section className="paper-card space-y-2.5 rounded-lg p-4" aria-label="رسائل البنك أو المحفظة">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">رسائل البنك</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            status.enabled ? "bg-primary-soft text-primary" : "bg-bg-warm text-muted"
          }`}
        >
          {status.enabled ? "مفعّل" : "متوقف"}
        </span>
      </div>

      {!supported ? (
        <p className="rounded-md bg-primary-soft p-3 text-sm text-primary">متاح في نسخة أندرويد فقط.</p>
      ) : (
        <>
          {sameOwner ? (
            <Button
              className="w-full"
              disabled={busy || (!status.enabled && captureMode === "sms" && chosen.length === 0)}
              onClick={() => (status.enabled ? stop() : start())}
            >
              {busy ? "جارٍ…" : status.enabled ? "إيقاف" : "تشغيل"}
            </Button>
          ) : (
            <p role="alert" className="text-sm text-red-600">
              الإعدادات مرتبطة بحساب آخر. أوقف الميزة من الحساب القديم الأول.
            </p>
          )}

          {!status.readGranted ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-danger/40 px-3 py-2">
              <p className="text-sm text-danger">إذن قراءة الرسائل مرفوض</p>
              <Button size="sm" disabled={busy} onClick={() => void run(async () => {
                const result = await BankSms.requestReadAccess();
                if (!result.granted) throw new Error("الإذن لسه مرفوض. من «إعدادات التطبيق» امنح «الرسائل» وجرب تاني.");
              })}>
                امنح الإذن
              </Button>
            </div>
          ) : null}

          {addresses.length ? (
            <ul className="divide-y divide-border/60">
              {addresses.map((address) => {
                const on = isOn(address);
                return (
                  <li key={address}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(address)}
                      className="flex w-full items-center justify-between gap-3 py-2 text-sm"
                    >
                      <span dir="ltr" className="min-w-0 truncate">{address}</span>
                      <span className={on ? "text-primary" : "text-subtle"} aria-hidden>{on ? "✓" : "○"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">لسه مفيش مرسلين محفوظين.</p>
          )}

          <div className="flex items-center justify-between gap-3 text-sm">
            <Label htmlFor="bank-scan-period">فترة القراءة</Label>
            <InlineSelect
              id="bank-scan-period"
              value={period}
              onChange={choosePeriod}
              ariaLabel="فترة قراءة الرسائل"
              options={SCAN_PERIODS.map((item) => ({ value: item.value, label: item.label }))}
            />
          </div>

          <details className="rounded-md border border-border/70">
            <summary className="cursor-pointer px-3 py-2 text-sm text-muted">تفاصيل</summary>
            <div className="space-y-2 px-3 pb-3 text-xs leading-5">
              <p>
                النسخة {appLabel} · آخر حدث: {status.lastEvent?.source === "manual" ? "قراءة يدوية" : status.lastEvent?.outcome ? "إشعار محلي" : "—"}
              </p>
              <p>
                آخر قراءة: {scannedOnce ? `${clock(newestSms?.at ?? status.lastEvent?.at ?? Date.now())} · ${scanned.toLocaleString("ar-EG")} رسالة` : "لسه ما اقرأتش"}
              </p>
              <p>
                عمليات تنتظر: {(status.pending ?? 0).toLocaleString("ar-EG")} · الاستقبال: {status.granted ? "ممنوح" : "غير ممنوح"} · القراءة: {status.readGranted ? "ممنوح" : "غير ممنوح"}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" variant="outline" disabled={busy || scanning} onClick={() => void scan()}>
                  {scanning ? "جارٍ الفحص…" : "افحص رسائلي"}
                </Button>
                {/* These gates compare the APK's versionCode, so the number must keep
                    rising across every rebuild — including across a package rename. */}
                <Button size="sm" variant="outline" disabled={busy || appCode < 38} onClick={readLatest}>
                  اقرأ آخر رسالة الآن
                </Button>
              </div>
              {appCode > 0 && appCode < 38 ? (
                <p className="text-danger">«اقرأ آخر رسالة» محتاج نسخة ٣.١٥ أو أحدث. المثبتة {appLabel}.</p>
              ) : null}
              {scannedOnce && appCode > 0 && appCode < 39 ? (
                <p className="text-muted">قائمة الرسائل محتاجة نسخة ٣.١٧ أو أحدث.</p>
              ) : null}
              {latestResult ? (
                <p className="rounded-md bg-bg-warm/60 p-2">
                  النتيجة:{" "}
                  {latestResult.outcome === "saved"
                    ? `${latestResult.kind === "credit" ? "وارد" : "اتسجلت"}${latestResult.amount ? ` — ${money(latestResult.amount)} جنيه` : ""}${latestResult.sender ? ` من ${latestResult.sender}` : ""}`
                    : latestResult.outcome === "duplicate"
                      ? "متسجلة قبل كده — مفيش إشعار"
                      : latestResult.outcome === "unparsed"
                        ? "مفيش مبلغ مفهوم في الرسالة"
                        : latestResult.outcome === "old"
                          ? "قديمة قبل التفعيل"
                          : latestResult.outcome === "off"
                            ? "الميزة متوقفة"
                            : latestResult.outcome === "none"
                              ? "مفيش رسالة من المرسلين المعلّمين"
                              : latestResult.outcome === "stale"
                                ? "النسخة المثبتة أقدم من الموقع — نزّل آخر APK"
                                : latestResult.outcome}
                </p>
              ) : null}
              {scannedOnce && pickedSms?.at ? (
                <p className="rounded-md bg-bg-warm/60 p-2">
                  آخر رسالة من {pickedSms.sender || "المرسلين"}: {clock(pickedSms.at)} —{" "}
                  {pickedSms.parsed
                    ? pickedSms.kind === "credit" ? "وارد مفهوم" : "المبلغ مفهوم"
                    : "مفيش مبلغ مفهوم"}
                </p>
              ) : null}
              {scannedOnce && !pickedSms?.at && newestSms?.at ? (
                <p className="rounded-md bg-bg-warm/60 p-2">
                  أحدث رسالة: {clock(newestSms.at)}
                  {newestSms.sender ? ` · ${newestSms.sender}` : ""} —{" "}
                  {!newestSms.allowed ? "المرسل مش مسموح" : newestSms.parsed ? "المبلغ مفهوم" : "مفيش مبلغ مفهوم"}
                </p>
              ) : null}
              {recent.length ? (
                <div className="space-y-1.5 rounded-md bg-bg-warm/60 p-2">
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
              {status.captureModes?.includes("notifications") ? (
                <div className="space-y-2 rounded-md border border-border p-2">
                  <Label htmlFor="bank-capture-mode">طريقة الالتقاط</Label>
                  <InlineSelect
                    id="bank-capture-mode"
                    value={captureMode}
                    onChange={(value) => setCaptureMode(value as "sms" | "notifications")}
                    listClassName="max-h-40"
                    options={[
                      { value: "sms", label: "استقبال SMS" },
                      { value: "notifications", label: "إشعارات التطبيقات" },
                    ]}
                  />
                  {captureMode === "notifications" ? (
                    <Input
                      id="bank-senders"
                      value={senderFilter}
                      onChange={(e) => setSenderFilter(e.target.value)}
                      placeholder="اسم المرسل بالضبط، مفصول بفاصلة"
                    />
                  ) : null}
                </div>
              ) : null}
              {status.lastEvent?.outcome ? (
                <p className="text-subtle">آخر رسالة بنك: {outcomeText(status.lastEvent)}</p>
              ) : null}
              {status.storageWarning ? (
                <p role="alert" className="text-sm text-red-600">تعذر حفظ بعض العمليات. راجع مصروفاتك يدوياً.</p>
              ) : null}
              <p className="text-subtle">راجع المصروفات، القراءة التلقائية قد تخطئ.</p>
            </div>
          </details>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </section>
  );
}
