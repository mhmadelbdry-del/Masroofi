package com.masroofi.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.Telephony;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import org.json.*;
import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "BankSms", permissions = {
    @Permission(alias = "sms", strings = {Manifest.permission.RECEIVE_SMS}),
    @Permission(alias = "readSms", strings = {Manifest.permission.READ_SMS}),
    @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class BankSmsPlugin extends Plugin {
    /** Words that make a message look like it came from a bank or a wallet. */
    private static final Pattern BANKISH = Pattern.compile(
        "جنيه|ج\\.م|EGP|رصيد|حساب|خصم|شراء|تحويل|بطاقة|كارت|إيداع|ايداع|سحب|ATM|purchase|debit|credit|paid|payment|card|account",
        Pattern.CASE_INSENSITIVE);
    private static final int MAX_MESSAGES = 2000;
    private static final int MAX_SENDERS = 12;

    @PluginMethod public void requestAccess(PluginCall call) { requestPermissionForAlias("sms", call, "smsResult"); }
    @PermissionCallback private void smsResult(PluginCall call) {
        JSObject result = new JSObject(); result.put("granted", getPermissionState("sms") == PermissionState.GRANTED); call.resolve(result);
    }
    /** READ_SMS on its own, so the screen can ask for it in place instead of on the first scan. */
    @PluginMethod public void requestReadAccess(PluginCall call) { requestPermissionForAlias("readSms", call, "readAccessResult"); }
    @PermissionCallback private void readAccessResult(PluginCall call) {
        JSObject out = new JSObject();
        out.put("granted", getPermissionState("readSms") == PermissionState.GRANTED);
        call.resolve(out);
    }
    /** Android stops showing the dialog after two refusals: this opens the app's own page. */
    @PluginMethod public void openSettings(PluginCall call) {
        try {
            android.content.Intent intent = new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(android.net.Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) { call.reject("SETTINGS_FAILED"); }
    }
    @PluginMethod public void requestNotifications(PluginCall call) {
        if (android.os.Build.VERSION.SDK_INT < 33) { call.resolve(); return; }
        requestPermissionForAlias("notifications", call, "notificationsResult");
    }
    @PermissionCallback private void notificationsResult(PluginCall call) { call.resolve(); }
    /**
     * The saved activation is what the screen needs first, so nothing else is allowed
     * to fail this call: an unreadable queue is reported beside it, never instead of it.
     */
    @PluginMethod public void getStatus(PluginCall call) {
        JSObject out = new JSObject();
        try {
            JSONObject cfg = BankSmsStore.config(getContext());
            try { out = new JSObject(cfg.toString()); } catch (JSONException ignored) { }
        } catch (Exception ignored) { }
        out.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        out.put("readGranted", getPermissionState("readSms") == PermissionState.GRANTED);
        int pending = 0; boolean queueError = false;
        try { pending = BankSmsStore.queue(getContext()).length(); } catch (Exception e) { queueError = true; }
        out.put("pending", pending);
        out.put("queueError", queueError);
        out.put("storageWarning", BankSmsStore.hasError(getContext()));
        out.put("lastEvent", BankSmsStore.lastEvent(getContext()));
        call.resolve(out);
    }
    @PluginMethod public void configure(PluginCall call) {
        try {
            if (getPermissionState("sms") != PermissionState.GRANTED) { call.reject("SMS_PERMISSION"); return; }
            JSArray raw = call.getArray("senders");
            String owner = call.getString("ownerKey");
            String category = call.getString("categoryId");
            String[] senders = new String[raw == null ? 0 : raw.length()];
            for (int i = 0; i < senders.length; i++) {
                try { senders[i] = raw.getString(i); } catch (JSONException e) { senders[i] = null; }
            }
            String reason = BankSmsConfig.validate(senders, owner, category);
            if (reason != null) { call.reject(reason); return; }
            String[] cleaned = BankSmsConfig.clean(senders);
            JSONArray list = new JSONArray();
            for (String sender : cleaned) list.put(sender);
            JSONObject cfg = new JSONObject();
            cfg.put("enabled", true);
            cfg.put("senders", list);
            cfg.put("ownerKey", owner);
            cfg.put("categoryId", category == null ? "" : category);
            JSONObject old = BankSmsStore.config(getContext());
            cfg.put("enabledAt", old.optString("ownerKey").equals(owner) && old.optBoolean("enabled") ? old.optLong("enabledAt") : System.currentTimeMillis());
            BankSmsStore.configure(getContext(), cfg);
            JSObject out = new JSObject();
            out.put("saved", list.length());
            call.resolve(out);
        } catch (Exception e) {
            call.reject("STORE_FAILED");
        }
    }
    /** Reads the inbox on the device, groups it by sender and ranks the bank-like ones. Nothing leaves the phone. */
    @PluginMethod public void scanInbox(PluginCall call) {
        if (getPermissionState("readSms") != PermissionState.GRANTED) { requestPermissionForAlias("readSms", call, "scanPermissionResult"); return; }
        runScan(call);
    }
    @PermissionCallback private void scanPermissionResult(PluginCall call) {
        if (getPermissionState("readSms") != PermissionState.GRANTED) { call.reject("SMS_READ_DENIED"); return; }
        runScan(call);
    }
    private void runScan(final PluginCall call) {
        final int days = scanDays(call);
        final boolean apply = Boolean.TRUE.equals(call.getBoolean("apply"));
        new Thread(() -> {
            try {
                JSObject out = new JSObject();
                out.put("senders", scanSenders(days));
                out.put("recent", recentJson());
                if (apply) out.put("applied", applyPicked(getContext(), pickedSender, pickedPreview, pickedNewest));
                out.put("scanned", lastScanned);
                JSObject newest = new JSObject();
                newest.put("at", lastNewest);
                newest.put("sender", newestSender);
                newest.put("preview", newestPreview);
                newest.put("parsed", newestParsed);
                newest.put("allowed", newestAllowed);
                out.put("newest", newest);
                JSObject picked = new JSObject();
                picked.put("at", pickedNewest);
                picked.put("sender", pickedSender);
                picked.put("preview", pickedPreview);
                picked.put("parsed", pickedParsed);
                picked.put("kind", pickedKind);
                out.put("picked", picked);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Cannot read the SMS inbox");
            }
        }).start();
    }
    /** Default period when the screen sends none, and the longest period it may ask for. */
    private static final int DEFAULT_SCAN_DAYS = 30;
    private static final int MAX_SCAN_DAYS = 1825;
    /** How far back the scan reads: the period chosen on the screen, kept inside a sane range. */
    private int scanDays(PluginCall call) {
        Integer requested = call.getInt("days");
        if (requested == null) return DEFAULT_SCAN_DAYS;
        return Math.max(1, Math.min(MAX_SCAN_DAYS, requested));
    }
    private int lastScanned = 0;
    /** The newest message the scan actually saw, so the screen can say what it did with it. */
    private long lastNewest = 0;
    private String newestSender = "";
    private String newestPreview = "";
    private boolean newestParsed = false;
    private boolean newestAllowed = false;
    /** The newest message that actually came from a sender he picked. */
    private long pickedNewest = 0;
    private String pickedSender = "";
    private String pickedPreview = "";
    private boolean pickedParsed = false;
    private String pickedKind = "";
    private String latestBody = null;
    /** The last bank messages the scan read, newest first: the screen shows them in one list. */
    private final List<JSObject> recent = new ArrayList<>();
    private static final int RECENT_LIMIT = 10;
    private JSArray recentJson() {
        JSArray out = new JSArray();
        for (JSObject item : recent) out.put(item);
        return out;
    }
    /** Runs the newest picked message through the receiver's rules and says what happened. */
    private JSObject applyPicked(android.content.Context context, String sender, String preview, long stamp) {
        JSObject out = new JSObject();
        try {
            String body = latestBody;
            if (sender == null || sender.isEmpty() || stamp == 0 || body == null) { out.put("outcome", "none"); return out; }
            JSONObject config = BankSmsStore.config(context);
            BankSmsParser.Result read = BankSmsParser.analyze(body);
            BigDecimal amount = read == null ? null : read.amount;
            String kind = read == null ? "" : read.kindId();
            String outcome;
            if (!config.optBoolean("enabled")) outcome = "off";
            else if (read == null && !BankSmsParser.needsReview(body)) outcome = "unparsed";
            else if (stamp + 15L * 60L * 1000L < config.optLong("enabledAt")) outcome = "old";
            else {
                JSONObject entry = new JSONObject();
                entry.put("id", BankSmsStore.hash(sender.toUpperCase(java.util.Locale.ROOT) + "|" + stamp + "|" + body));
                entry.put("amount", amount == null ? "" : amount.toPlainString());
                entry.put("kind", kind);
                entry.put("sender", sender);
                String merchant = BankSmsParser.merchant(body);
                if (merchant != null) entry.put("merchant", merchant);
                entry.put("review", amount == null);
                if (amount == null) entry.put("preview", BankSmsParser.redact(body));
                java.text.SimpleDateFormat format = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.ROOT);
                format.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                entry.put("occurredAt", format.format(new java.util.Date(stamp)));
                entry.put("categoryId", config.optString("categoryId"));
                entry.put("ownerKey", config.optString("ownerKey"));
                boolean stored = BankSmsStore.enqueue(context, entry);
                outcome = stored ? "saved" : "duplicate";
                if (stored) BankSmsReceiver.notifyLatest(context, amount, sender, entry.getString("id"), kind);
            }
            BankSmsStore.event(context, sender, outcome, "manual");
            out.put("outcome", outcome);
            out.put("sender", sender);
            out.put("amount", amount == null ? "" : amount.toPlainString());
            out.put("kind", kind);
            out.put("at", stamp);
            out.put("preview", preview == null ? "" : preview);
        } catch (Exception e) {
            out.put("outcome", "failed");
        }
        return out;
    }

    /** Is this address one of the senders saved on the device? */
    private boolean isPicked(String address) {
        try {
            return isPicked(address, BankSmsStore.config(getContext()).optJSONArray("senders"));
        } catch (Exception ignored) { }
        return false;
    }
    /** The same question against a sender list already read, so one scan reads the list once. */
    private static boolean isPicked(String address, JSONArray allowed) {
        if (allowed == null || address == null) return false;
        for (int i = 0; i < allowed.length(); i++) {
            try { if (BankSmsReceiver.sameSender(address, allowed.getString(i))) return true; }
            catch (JSONException ignored) { }
        }
        return false;
    }
    /** Which way a message moves money, as the screen's short code. */
    private static String pickedKind(String body) {
        BankSmsParser.Result read = BankSmsParser.analyze(body);
        return read == null ? "" : read.kindId();
    }

    private JSArray scanSenders(int days) throws JSONException {
        Map<String, Candidate> bySender = new LinkedHashMap<>();
        recent.clear();
        JSONArray allowed = null;
        try { allowed = BankSmsStore.config(getContext()).optJSONArray("senders"); } catch (Exception ignored) { }
        long since = System.currentTimeMillis() - days * 24L * 3600L * 1000L;
        Cursor cursor = null;
        int scanned = 0;
        try {
            cursor = getContext().getContentResolver().query(
                Telephony.Sms.Inbox.CONTENT_URI,
                new String[]{ Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE },
                Telephony.Sms.DATE + " > ?",
                new String[]{ String.valueOf(since) },
                Telephony.Sms.DATE + " DESC");
            while (cursor != null && cursor.moveToNext() && scanned < MAX_MESSAGES) {
                scanned++;
                long stamp = cursor.getLong(2);
                if (stamp > lastNewest) lastNewest = stamp;
                String address = cursor.getString(0);
                String body = cursor.getString(1);
                if (address == null || body == null) continue;
                if (newestPreview.isEmpty()) {
                    newestSender = address.trim();
                    newestPreview = BankSmsParser.preview(body);
                    newestParsed = BankSmsParser.parse(body) != null;
                }
                if (pickedPreview.isEmpty() && isPicked(address, allowed)) {
                    pickedNewest = stamp;
                    pickedSender = address.trim();
                    pickedPreview = BankSmsParser.preview(body);
                    pickedParsed = BankSmsParser.analyze(body) != null;
                    pickedKind = pickedKind(body);
                    latestBody = body;
                }
                // The screen lists the newest bank messages so every message can be seen at once.
                if (recent.size() < RECENT_LIMIT && isPicked(address, allowed)) {
                    BankSmsParser.Result read = BankSmsParser.analyze(body);
                    JSObject item = new JSObject();
                    item.put("at", stamp);
                    item.put("sender", address.trim());
                    item.put("preview", BankSmsParser.preview(body, 60));
                    item.put("amount", read == null ? "" : read.amount.toPlainString());
                    item.put("kind", read == null ? "" : read.kindId());
                    try { item.put("key", BankSmsStore.hash(address.trim().toUpperCase(Locale.ROOT) + "|" + stamp + "|" + body)); }
                    catch (Exception ignored) { item.put("key", ""); }
                    recent.add(item);
                }
                String key = address.trim().toUpperCase(Locale.ROOT);
                if (key.isEmpty()) continue;
                Candidate candidate = bySender.get(key);
                if (candidate == null) {
                    candidate = new Candidate(address.trim());
                    bySender.put(key, candidate);
                }
                candidate.count++;
                boolean bankish = BANKISH.matcher(body).find();
                if (bankish) candidate.bankCount++;
                BigDecimal amount = BankSmsParser.parse(body);
                if (amount != null) {
                    candidate.debitCount++;
                    if (candidate.amount == null) {
                        candidate.amount = amount;
                        candidate.merchant = BankSmsParser.merchant(body);
                        candidate.sample = BankSmsParser.preview(body);
                    }
                }
                if (candidate.fallbackSample == null) candidate.fallbackSample = BankSmsParser.preview(body);
            }
        } finally {
            if (cursor != null) cursor.close();
        }
        lastScanned = scanned;
        newestAllowed = isPicked(newestSender, allowed);
        List<Candidate> ranked = new ArrayList<>();
        for (Candidate candidate : bySender.values()) {
            candidate.score = candidate.debitCount * 20 + candidate.bankCount * 5;
            if (candidate.score > 0) ranked.add(candidate);
        }
        ranked.sort((a, b) -> b.score != a.score ? b.score - a.score : b.count - a.count);
        JSArray out = new JSArray();
        for (int i = 0; i < ranked.size() && i < MAX_SENDERS; i++) {
            Candidate candidate = ranked.get(i);
            JSObject item = new JSObject();
            item.put("address", candidate.address);
            item.put("count", candidate.count);
            item.put("bankCount", candidate.bankCount);
            item.put("debitCount", candidate.debitCount);
            item.put("score", candidate.score);
            item.put("sample", candidate.sample != null ? candidate.sample : (candidate.fallbackSample != null ? candidate.fallbackSample : ""));
            item.put("amount", candidate.amount != null ? candidate.amount.toPlainString() : "");
            item.put("merchant", candidate.merchant != null ? candidate.merchant : "");
            out.put(item);
        }
        return out;
    }
    private static final class Candidate {
        final String address;
        int count;
        int bankCount;
        int debitCount;
        int score;
        String sample;
        String fallbackSample;
        BigDecimal amount;
        String merchant;
        Candidate(String address) { this.address = address; }
    }
    /** The transaction the notification opened the app for, with what the screen needs to fill it in. */
    @PluginMethod public void takeLaunch(PluginCall call) {
        JSObject out = new JSObject();
        try {
            String id = BankSmsStore.takeLaunch(getContext());
            out.put("id", id == null ? "" : id);
            if (id == null || id.isEmpty()) { call.resolve(out); return; }
            JSONArray queue = BankSmsStore.queue(getContext());
            for (int i = 0; i < queue.length(); i++) {
                JSONObject entry = queue.getJSONObject(i);
                if (!entry.getString("id").equals(id)) continue;
                out.put("amount", entry.optString("amount"));
                out.put("kind", entry.optString("kind"));
                out.put("sender", entry.optString("sender"));
                out.put("merchant", entry.optString("merchant"));
                out.put("occurredAt", entry.optString("occurredAt"));
                out.put("accepted", entry.optBoolean("accepted"));
                break;
            }
            call.resolve(out);
        } catch (Exception e) {
            call.reject("LAUNCH_FAILED");
        }
    }
    @PluginMethod public void getPending(PluginCall call) {
        try {
            String owner = call.getString("ownerKey", "");
            if (!BankSmsStore.config(getContext()).optString("ownerKey").equals(owner)) { call.reject("Account mismatch"); return; }
            JSObject out = new JSObject(); out.put("entries", BankSmsStore.queue(getContext())); call.resolve(out);
        } catch (Exception e) { call.reject("Cannot read pending transactions"); }
    }
    @PluginMethod public void acknowledge(PluginCall call) {
        try { BankSmsStore.acknowledge(getContext(), call.getString("ownerKey", ""), call.getString("id", "")); call.resolve(); }
        catch (Exception e) { call.reject("Cannot confirm transaction sync"); }
    }
    @PluginMethod public void clearQueue(PluginCall call) {
        try {
            JSObject out = new JSObject();
            out.put("cleared", BankSmsStore.clearQueue(getContext()));
            call.resolve(out);
        } catch (Exception e) { call.reject("Cannot clear stored messages"); }
    }

    /** Reads the newest message from a saved sender and runs it through the same rules as a live one. */
    @PluginMethod public void processLatest(PluginCall call) {
        new Thread(() -> {
            try {
                JSObject out = new JSObject();
                android.content.Context context = getContext();
                JSONObject config = BankSmsStore.config(context);
                Cursor cursor = context.getContentResolver().query(
                    Telephony.Sms.Inbox.CONTENT_URI,
                    new String[]{ Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE },
                    null, null, Telephony.Sms.DATE + " DESC");
                String sender = null, body = null;
                long stamp = 0;
                while (cursor != null && cursor.moveToNext()) {
                    String address = cursor.getString(0);
                    if (address == null || !isPicked(address)) continue;
                    sender = address.trim();
                    body = cursor.getString(1);
                    stamp = cursor.getLong(2);
                    break;
                }
                if (cursor != null) cursor.close();
                if (sender == null || body == null) {
                    out.put("outcome", "none");
                    call.resolve(out);
                    return;
                }
                String outcome;
                BankSmsParser.Result read = BankSmsParser.analyze(body);
                BigDecimal amount = read == null ? null : read.amount;
                String kind = read == null ? "" : read.kindId();
                if (!config.optBoolean("enabled")) outcome = "off";
                else if (read == null && !BankSmsParser.needsReview(body)) outcome = "unparsed";
                else if (stamp + 15L * 60L * 1000L < config.optLong("enabledAt")) outcome = "old";
                else {
                    JSONObject entry = new JSONObject();
                    entry.put("id", BankSmsStore.hash(sender.toUpperCase(java.util.Locale.ROOT) + "|" + stamp + "|" + body));
                    entry.put("amount", amount == null ? "" : amount.toPlainString());
                    entry.put("kind", kind);
                    entry.put("sender", sender);
                    String merchant = BankSmsParser.merchant(body);
                    if (merchant != null) entry.put("merchant", merchant);
                    entry.put("review", amount == null);
                    if (amount == null) entry.put("preview", BankSmsParser.redact(body));
                    java.text.SimpleDateFormat format = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.ROOT);
                    format.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                    entry.put("occurredAt", format.format(new java.util.Date(stamp)));
                    entry.put("categoryId", config.optString("categoryId"));
                    entry.put("ownerKey", config.optString("ownerKey"));
                    boolean stored = BankSmsStore.enqueue(context, entry);
                    outcome = stored ? "saved" : "duplicate";
                    if (stored) BankSmsReceiver.notifyLatest(context, amount, sender, entry.getString("id"), kind);
                }
                BankSmsStore.event(context, sender, outcome, "manual");
                out.put("outcome", outcome);
                out.put("sender", sender);
                out.put("preview", BankSmsParser.preview(body));
                out.put("amount", amount == null ? "" : amount.toPlainString());
                out.put("kind", kind);
                out.put("at", stamp);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("LATEST_FAILED");
            }
        }).start();
    }

    @PluginMethod public void disable(PluginCall call) {
        try { BankSmsStore.disable(getContext()); call.resolve(); }
        catch (Exception e) { call.reject("Cannot clear SMS data"); }
    }
}
