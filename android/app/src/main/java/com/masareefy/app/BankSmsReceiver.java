package com.masareefy.app;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import org.json.*;
import java.math.BigDecimal;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public class BankSmsReceiver extends BroadcastReceiver {
    /** «سجّلها» carries the queued transaction it wants the app to open on. */
    static final String EXTRA_ACCEPT_ID = "accept_entry_id";
    static final String EXTRA_ACCEPT = "accept_entry";
    /** A carrier timestamp can sit a little behind the phone's clock. */
    private static final long CLOCK_GRACE_MS = 15L * 60L * 1000L;
    private static final String TAG = "MasroofiSms";

    @Override public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        String sender = null;
        try {
            JSONObject config = BankSmsStore.config(context);
            SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
            if (parts == null || parts.length == 0) return;
            sender = parts[0].getOriginatingAddress();
            if (!config.optBoolean("enabled")) { record(context, sender, "off", null); return; }
            JSONArray allowed = config.optJSONArray("senders"); boolean matched = false;
            if (sender == null || allowed == null) { record(context, sender, "sender", "no list"); return; }
            for (int i = 0; i < allowed.length(); i++) if (sameSender(sender, allowed.getString(i))) matched = true;
            if (!matched) { record(context, sender, "sender", null); return; }
            StringBuilder body = new StringBuilder();
            for (SmsMessage part : parts) {
                if (!sameSender(sender, part.getOriginatingAddress())) { record(context, sender, "sender", "mixed parts"); return; }
                body.append(part.getMessageBody());
            }
            BankSmsParser.Result read = BankSmsParser.analyze(body.toString());
            BigDecimal amount = read == null ? null : read.amount;
            String kind = read == null ? "" : read.kindId();
            if (read == null && !BankSmsParser.needsReview(body.toString())) {
                record(context, sender, "unparsed", BankSmsParser.preview(body.toString()));
                return;
            }
            long timestamp = parts[0].getTimestampMillis();
            if (timestamp + CLOCK_GRACE_MS < config.optLong("enabledAt")) {
                record(context, sender, "old", null);
                return;
            }
            JSONObject entry = new JSONObject();
            entry.put("id", BankSmsStore.hash(sender.toUpperCase(java.util.Locale.ROOT) + "|" + timestamp + "|" + body));
            entry.put("amount", amount == null ? "" : amount.toPlainString());
            entry.put("kind", kind);
            entry.put("sender", sender.trim());
            String merchant = BankSmsParser.merchant(body.toString());
            if (merchant != null) entry.put("merchant", merchant);
            entry.put("review", amount == null);
            if (amount == null) entry.put("preview", BankSmsParser.redact(body.toString()));
            SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
            dateFormat.setTimeZone(TimeZone.getTimeZone("UTC"));
            entry.put("occurredAt", dateFormat.format(new Date(timestamp)));
            entry.put("categoryId", config.optString("categoryId"));
            entry.put("ownerKey", config.optString("ownerKey"));
            boolean stored = BankSmsStore.enqueue(context, entry);
            record(context, sender, stored ? "saved" : "duplicate", null);
            if (stored) notifySaved(context, amount, sender, entry.getString("id"), kind);
        } catch (Exception e) {
            BankSmsStore.error(context);
            record(context, sender, "failed", e.getClass().getSimpleName());
        }
    }

    /** Same number, whatever the spacing, the case or the country prefix. */
    static boolean sameSender(String a, String b) {
        if (a == null || b == null) return false;
        String left = a.trim(), right = b.trim();
        if (left.equalsIgnoreCase(right)) return true;
        String dl = digits(left), dr = digits(right);
        return !dl.isEmpty() && !dr.isEmpty() && (dl.equals(dr) || dl.endsWith(dr) || dr.endsWith(dl));
    }

    private static String digits(String value) {
        return value.replaceAll("[^0-9]", "");
    }

    private static void record(Context context, String sender, String outcome, String detail) {
        BankSmsStore.event(context, sender, outcome, detail, "live");
        android.util.Log.i(TAG, outcome + (sender == null ? "" : " from " + sender) + (detail == null ? "" : " (" + detail + ")"));
    }

    static void cancel(Context context, String entryId) {
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.cancel(notificationId(entryId));
        } catch (Throwable ignored) {
            // The notification may already be gone.
        }
    }

    private static int notificationId(String entryId) {
        return 4100 + Math.abs(entryId.hashCode() % 100000);
    }

    /** The same notification, reachable from the «read it now» button. */
    static void notifyLatest(Context context, BigDecimal amount, String sender, String entryId, String kind) { notifySaved(context, amount, sender, entryId, kind); }

    private static void notifySaved(Context context, BigDecimal amount, String sender, String entryId, String kind) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(new NotificationChannel("bank_sms", "رسائل البنك", NotificationManager.IMPORTANCE_HIGH));
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) return;
        PendingIntent pending = PendingIntent.getActivity(context, 41, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, "bank_sms") : new Notification.Builder(context);
        String title = amount == null
            ? "مصاريفي: رسالة بنك تحتاج مراجعة"
            : BankSmsParser.Kind.CREDIT.id.equals(kind)
                ? "مصاريفي: " + amount.stripTrailingZeros().toPlainString() + " جنيه وارد من " + (sender == null ? "البنك" : sender.trim())
                : "مصاريفي: " + amount.stripTrailingZeros().toPlainString() + " جنيه من " + (sender == null ? "البنك" : sender.trim());
        String text = amount == null
            ? "هل ترغب في تسجيلها؟"
            : "هل ترغب في تسجيلها؟ اضغط «سجّلها» أو افتح مصاريفي لتكتب الاسم والفئة.";
        builder.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title).setContentText(text)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(pending).setAutoCancel(true);
        // «سجّلها» opens the app on this transaction. The activity itself does the accepting:
        // Android 12+ forbids a notification from starting an activity through a receiver.
        Intent accept = new Intent(context, MainActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .putExtra(EXTRA_ACCEPT_ID, entryId)
            .putExtra(EXTRA_ACCEPT, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Intent dismiss = new Intent(context, BankSmsActionReceiver.class)
            .setAction(BankSmsActionReceiver.ACTION_DISMISS)
            .putExtra(BankSmsActionReceiver.EXTRA_ID, entryId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        builder.addAction(new Notification.Action.Builder(null, "سجّلها", PendingIntent.getActivity(context, notificationId(entryId) + 1, accept, flags)).build());
        builder.addAction(new Notification.Action.Builder(null, "تجاهلها", PendingIntent.getBroadcast(context, notificationId(entryId) + 2, dismiss, flags)).build());
        manager.notify(notificationId(entryId), builder.build());
    }
}
