package com.masareefy.app;

import java.math.BigDecimal;
import java.util.regex.*;

/**
 * Reads a bank or wallet message: how much money moved, and which way it went.
 * Debit is money out of the account, credit is money in. Nothing is guessed:
 * a message that says both, or names no amount, comes back as null so the app
 * asks about it instead of inventing a transaction.
 */
public final class BankSmsParser {
    /** Which way the money went. */
    public enum Kind {
        DEBIT("debit"), CREDIT("credit");
        public final String id;
        Kind(String id) { this.id = id; }
    }

    /** An amount and its direction, read from one message. */
    public static final class Result {
        public final BigDecimal amount;
        public final Kind kind;
        Result(BigDecimal amount, Kind kind) { this.amount = amount; this.kind = kind; }
        public String kindId() { return kind.id; }
    }

    private static final String N = "(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?";
    private static final String CUR = "(?:EGP|LE|E£|ج\\.?\\s?م\\.?|جنيه(?:ا|اً)?)";
    /** EGP2,000.00 · EGP 2,000.00 · 2,000.00 EGP · 516.53 جنيه — Arabic digits too. */
    private static final Pattern MONEY = Pattern.compile(
        "(?:" + CUR + ")\\s*(" + N + ")(?![0-9.,])|(?<![0-9.,])(" + N + ")\\s*(?:" + CUR + ")",
        Pattern.CASE_INSENSITIVE);
    /** Says money left the account, in so many words. */
    private static final Pattern DEBIT_STRONG = Pattern.compile(
        "\\b(?:debited|debit|purchased|purchase|spent|withdrawal|withdrawn|withdraw|atm|outgoing\\s+transfer)\\b"
            + "|(?:تم\\s+)?(?:خصم|سحب|مسحوب|شراء)|حوالة\\s+صادرة",
        Pattern.CASE_INSENSITIVE);
    /** Says money came into the account, in so many words. */
    private static final Pattern CREDIT_STRONG = Pattern.compile(
        "\\b(?:credited|deposited|deposit|received|refunded|incoming\\s+transfer|salary)\\b"
            + "|(?:تم\\s+)?(?:إيداع|ايداع|استلام|استلمت|إضافة|اضافة|أضيف|اضيف|استرداد)|حوالة\\s+واردة",
        Pattern.CASE_INSENSITIVE);
    /** "paid" and "payment" are debit words unless the message also says it came in. */
    private static final Pattern DEBIT_WEAK = Pattern.compile(
        "\\b(?:paid|payment)\\b|(?:تم\\s+)?(?:دفع|صرف)", Pattern.CASE_INSENSITIVE);
    private static final Pattern CREDIT_WEAK = Pattern.compile(
        "\\bincoming\\b|\\bcredit\\b(?!\\s+card)|وارد", Pattern.CASE_INSENSITIVE);
    /** Messages that carry a number but never a transaction amount. */
    private static final Pattern EXCLUDE = Pattern.compile(
        "\\b(?:otp|verification|declined|failed|reversed|reversal|blocked|due|outstanding|statement|offer|discount|"
            + "cashback|promotion|bonus|recharge|top.?up)\\b"
            + "|رمز|كود|تحقق|مرفوض|فشل|ملغي|إلغاء|الغاء|مستحق|عرض|عروض|خصومات|كاش\\s*باك|استمتع|وفر|توفير|شحن|تغذية",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern FX = Pattern.compile(
        "(?i)\\b(USD|EUR|GBP|SAR|AED)\\b|دولار|يورو|ريال|درهم");
    private static final Pattern BALANCE = Pattern.compile(
        "(?i)available|remaining|balance|الرصيد|رصيد|المتاح");

    private BankSmsParser() {}

    /** The amount and its direction, or null when this message is not one clear transaction. */
    public static Result analyze(String body) {
        if (body == null || body.length() > 5000) return null;
        String s = normalize(body);
        if (EXCLUDE.matcher(s).find() || FX.matcher(s).find()) return null;
        Kind kind = direction(s);
        if (kind == null) return null;
        // Ignore balance sections, but never select a number from one.
        String head = BALANCE.split(s, 2)[0];
        Matcher m = MONEY.matcher(head);
        if (!m.find()) return null;
        String value = m.group(1) != null ? m.group(1) : m.group(2);
        if (m.find()) return null; // More than one pre-balance amount is ambiguous.
        try {
            BigDecimal amount = new BigDecimal(value.replace(",", ""));
            if (amount.signum() <= 0 || amount.compareTo(new BigDecimal("1000000")) > 0) return null;
            return new Result(amount, kind);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** The amount of a debit message, or null. Kept for the callers that only ask about spending. */
    public static BigDecimal parse(String body) {
        Result result = analyze(body);
        return result != null && result.kind == Kind.DEBIT ? result.amount : null;
    }

    /** Which way the money went, or null when the message does not say one way only. */
    static Kind direction(String text) {
        boolean out = DEBIT_STRONG.matcher(text).find();
        boolean in = CREDIT_STRONG.matcher(text).find();
        if (out && in) return null; // Both directions in one message: ask, do not guess.
        if (out) return Kind.DEBIT;
        if (in) return Kind.CREDIT;
        boolean weakOut = DEBIT_WEAK.matcher(text).find();
        boolean weakIn = CREDIT_WEAK.matcher(text).find();
        if (weakOut && !weakIn) return Kind.DEBIT;
        if (weakIn && !weakOut) return Kind.CREDIT;
        return null;
    }

    /** True when this looks like a bank message the parser could not read as one transaction. */
    public static boolean needsReview(String body) {
        if (body == null || body.length() > 5000) return false;
        String text = normalize(body);
        if (EXCLUDE.matcher(text).find() || FX.matcher(text).find()) return false;
        if (direction(text) == null) return false;
        return analyze(body) == null;
    }

    /** Words that end a merchant name: they introduce the card, balance or date that follows it. */
    private static final Pattern MERCHANT_STOP = Pattern.compile("(?i)\\s+(?:باستخدام|بواسطة|using|with|card|بطاقة|كارت|الرصيد|رصيد|رصيدك|المتاح|available|balance|on|في\\s+\\d|بتاريخ|date|ref|رقم\\s+العملية|transaction|حسابك|account)\\b.*$");
    private static final Pattern MERCHANT_LATIN_AFTER_ARABIC = Pattern.compile("(?:من|لدى|عند|لصالح|على)\\s+([A-Za-z][A-Za-z0-9&'.\\- ]{1,40})");
    private static final Pattern MERCHANT_ARABIC_AFTER_ARABIC = Pattern.compile("(?:من|لدى|عند|لصالح)\\s+([\\u0621-\\u064A][\\u0621-\\u064A0-9&'.\\- ]{1,40})");
    private static final Pattern MERCHANT_ENGLISH = Pattern.compile("\\b(?:at|merchant|to)\\s+([A-Za-z][A-Za-z0-9&'.\\- ]{1,40})", Pattern.CASE_INSENSITIVE);
    private static final Pattern MERCHANT_LABEL = Pattern.compile("(?i)(?:merchant|التاجر|الجهة)\\s*[:\\-]\\s*([^,;\\n]{2,40})");

    /** Merchant or description for a message, or null when the text does not name one. */
    public static String merchant(String body) {
        if (body == null || body.length() > 5000) return null;
        String s = normalize(body).replaceAll("\\s+", " ");
        Matcher label = MERCHANT_LABEL.matcher(s);
        if (label.find()) return clean(label.group(1));
        String afterArabic = firstMerchant(MERCHANT_LATIN_AFTER_ARABIC, s);
        if (afterArabic != null) return afterArabic;
        String arabic = firstMerchant(MERCHANT_ARABIC_AFTER_ARABIC, s);
        if (arabic != null) return arabic;
        String english = firstMerchant(MERCHANT_ENGLISH, s);
        if (english != null) return english;
        return null;
    }
    private static String firstMerchant(Pattern pattern, String text) {
        Matcher m = pattern.matcher(text);
        while (m.find()) {
            String value = clean(m.group(1));
            if (value != null) return value;
        }
        return null;
    }
    private static String clean(String raw) {
        if (raw == null) return null;
        String value = MERCHANT_STOP.matcher(" " + raw.trim()).replaceFirst("").trim();
        value = value.replaceAll("^[\\s:.,\\-]+", "").replaceAll("[\\s:.,\\-]+$", "");
        value = value.replaceAll("\\s{2,}", " ");
        if (value.length() < 2) return null;
        if (value.length() > 40) value = value.substring(0, 40).trim();
        if (value.matches("(?i)^(\\d+|card|بطاقة|كارت|حسابك|account)$")) return null;
        return value;
    }
    public static String redact(String text) {
        return normalize(text).replaceAll("[0-9]+(?:[.,/:-][0-9]+)*", "#").substring(0, Math.min(normalize(text).replaceAll("[0-9]+(?:[.,/:-][0-9]+)*", "#").length(), 600));
    }
    /** One readable line for a sender preview: digits masked, long card and account numbers hidden. */
    public static String preview(String text) {
        return preview(text, 90);
    }
    /** The same line, cut to a chosen length: the «last 10 messages» list shows the first 60. */
    public static String preview(String text, int max) {
        if (text == null) return "";
        String first = normalize(text).split("\\r?\\n", 2)[0].replaceAll("\\s+", " ").trim();
        first = first.replaceAll("[0-9]{5,}", "#");
        if (first.length() > max) first = first.substring(0, max).trim() + "…";
        return first;
    }
    static String normalize(String text) {
        StringBuilder s = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (c >= '٠' && c <= '٩') c = (char) ('0' + c - '٠');
            if (c >= '۰' && c <= '۹') c = (char) ('0' + c - '۰');
            if (c == '٫') c = '.';
            if (c == '٬') c = ',';
            if (c != '\u200f' && c != '\u200e') s.append(c);
        }
        return s.toString().replace('\u00a0', ' ');
    }
}
