package com.masroofi.app;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.regex.*;

/** Intentionally narrow EGP debit parser. No balance, OTP, credit or FX guesses. */
public final class BankSmsParser {
    private static final String N = "(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?";
    private static final Pattern MONEY = Pattern.compile("(?:EGP|LE|E£|ج\\.?\\s?م\\.?|جنيه(?:ا|اً)?)\\s*(" + N + ")(?![0-9.,])|(?<![0-9.,])(" + N + ")\\s*(?:EGP|LE|E£|ج\\.?\\s?م\\.?|جنيه(?:ا|اً)?)", Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT = Pattern.compile("\\b(purchase|purchased|paid|payment of|debited|spent)\\b|(?:تم\\s+)?(?:خصم|دفع)|شراء", Pattern.CASE_INSENSITIVE);
    private static final Pattern EXCLUDE = Pattern.compile("\\b(otp|verification|declined|failed|reversed|reversal|refunded|refund|credited|received|deposit|withdrawal|transfer|top.?up|recharge|cash.?in|due|outstanding|offer|discount|cashback|promotion|bonus)\\b|رمز|كود|تحقق|مرفوض|فشل|إلغاء|الغاء|استرداد|إيداع|ايداع|إضافة|اضافة|تحويل|سحب|شحن|تغذية|مستحق|خصومات|عرض|عروض|استمتع|وفر|توفير|كاش\\s*باك", Pattern.CASE_INSENSITIVE);
    /** Words that end a merchant name: they introduce the card, balance or date that follows it. */
    private static final Pattern MERCHANT_STOP = Pattern.compile("(?i)\\s+(?:باستخدام|بواسطة|using|with|card|بطاقة|كارت|الرصيد|رصيد|رصيدك|المتاح|available|balance|on|في\\s+\\d|بتاريخ|date|ref|رقم\\s+العملية|transaction|حسابك|account)\\b.*$");
    private static final Pattern MERCHANT_LATIN_AFTER_ARABIC = Pattern.compile("(?:من|لدى|عند|لصالح|على)\\s+([A-Za-z][A-Za-z0-9&'.\\- ]{1,40})");
    private static final Pattern MERCHANT_ARABIC_AFTER_ARABIC = Pattern.compile("(?:من|لدى|عند|لصالح)\\s+([\\u0621-\\u064A][\\u0621-\\u064A0-9&'.\\- ]{1,40})");
    private static final Pattern MERCHANT_ENGLISH = Pattern.compile("\\b(?:at|merchant|to)\\s+([A-Za-z][A-Za-z0-9&'.\\- ]{1,40})", Pattern.CASE_INSENSITIVE);
    private static final Pattern MERCHANT_LABEL = Pattern.compile("(?i)(?:merchant|التاجر|الجهة)\\s*[:\\-]\\s*([^,;\\n]{2,40})");

    public static BigDecimal parse(String body) {
        if (body == null || body.length() > 5000) return null;
        String s = normalize(body);
        if (EXCLUDE.matcher(s).find() || !DEBIT.matcher(s).find()) return null;
        if (Pattern.compile("(?i)\\b(USD|EUR|GBP|SAR|AED)\\b|دولار|يورو|ريال|درهم").matcher(s).find()) return null;
        // Ignore balance sections, but never select a number from one.
        s = s.split("(?i)available|remaining|balance|الرصيد|رصيد|المتاح", 2)[0];
        Matcher m = MONEY.matcher(s);
        if (!m.find()) return null;
        String value = m.group(1) != null ? m.group(1) : m.group(2);
        if (m.find()) return null; // More than one pre-balance amount is ambiguous.
        try {
            BigDecimal amount = new BigDecimal(value.replace(",", ""));
            return amount.signum() > 0 && amount.compareTo(new BigDecimal("1000000")) <= 0 ? amount : null;
        } catch (NumberFormatException e) { return null; }
    }
    public static boolean needsReview(String body) {
        if (body == null || body.length() > 5000) return false;
        String text = normalize(body);
        return !EXCLUDE.matcher(text).find() && DEBIT.matcher(text).find();
    }
    /** Merchant or description for a debit message, or null when the text does not name one. */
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
        if (text == null) return "";
        String first = normalize(text).split("\\r?\\n", 2)[0].replaceAll("\\s+", " ").trim();
        first = first.replaceAll("[0-9]{5,}", "#");
        if (first.length() > 90) first = first.substring(0, 90).trim() + "…";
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
