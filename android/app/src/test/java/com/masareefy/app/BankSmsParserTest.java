package com.masareefy.app;

import java.math.BigDecimal;

/** Runs the real parser over one message per bank family and prints the verdict. */
public final class BankSmsParserTest {
    static int pass = 0, fail = 0;

    static void check(String label, String body, String wantAmount, String wantKind) {
        BankSmsParser.Result result = BankSmsParser.analyze(body);
        String gotAmount = result == null ? null : result.amount.toPlainString();
        String gotKind = result == null ? null : result.kindId();
        boolean ok = wantAmount == null
            ? result == null
            : wantAmount.equals(gotAmount) && wantKind != null && wantKind.equals(gotKind);
        if (ok) {
            pass++;
            System.out.println("PASS  " + label + " -> " + gotAmount + " " + gotKind);
        } else {
            fail++;
            System.out.println("FAIL  " + label + " -> amount=" + gotAmount + " kind=" + gotKind
                + " (want " + wantAmount + " " + wantKind + ")");
        }
    }

    static void checkReview(String label, String body, boolean want) {
        boolean got = BankSmsParser.needsReview(body);
        if (got == want) { pass++; System.out.println("PASS  " + label + " -> review=" + got); }
        else { fail++; System.out.println("FAIL  " + label + " -> review=" + got + " (want " + want + ")"); }
    }

    static void checkSeen(String label, String list, String key, boolean want) {
        boolean got = BankSmsSeen.has(list, key);
        if (got == want) { pass++; System.out.println("PASS  " + label + " -> " + got); }
        else { fail++; System.out.println("FAIL  " + label + " -> " + got + " (want " + want + ")"); }
    }

    public static void main(String[] args) {
        // The message that stopped the app on the phone.
        check("CA-Egypt credited (the one that failed)",
            "Your card/account 7499 was credited by EGP2,000.00 on 13/12",
            "2000.00", "credit");
        check("CA-Egypt debited",
            "Your card/account 7499 was debited by EGP150.00 on 13/12",
            "150.00", "debit");
        check("EGP with a space",
            "Purchase of EGP 2,000.00 at CARREFOUR on card ending 4321",
            "2000.00", "debit");
        check("amount before the currency",
            "Your card was debited by 2,000.00 EGP on 13/12",
            "2000.00", "debit");
        check("Arabic amount before جنيه",
            "خصم 516.53 جنيه من حساب 7499 بتاريخ 23/11",
            "516.53", "debit");
        check("Arabic إيداع",
            "تم إيداع 3,000.00 جنيه في حسابك رقم 7499",
            "3000.00", "credit");
        check("Arabic استلام",
            "تم استلام 1,000.00 جنيه من AHMED في حسابك",
            "1000.00", "credit");
        check("Arabic سحب",
            "تم سحب 700.00 جنيه من ماكينة ATM",
            "700.00", "debit");
        check("Arabic دفع",
            "تم دفع 45 جنيه من المحفظة لمتجر تجريبي",
            "45", "debit");
        check("Arabic شراء",
            "بنك مصر: عملية شراء بمبلغ 320.00 جنيه لدى METRO MARKET باستخدام بطاقة تنتهي بـ 9988",
            "320.00", "debit");
        check("English withdrawal",
            "CIB: Withdrawal of EGP 2,000.00 from ATM 00123",
            "2000.00", "debit");
        check("English payment",
            "Payment of EGP 75.00 to VODAFONE",
            "75.00", "debit");
        check("English deposit",
            "Deposit of EGP 500.00 to your account ending 7499",
            "500.00", "credit");
        check("English refund credited",
            "CIB: Refund of EGP 100.00 credited to your card ending 4321",
            "100.00", "credit");
        check("Arabic-Indic digits",
            "بنك مصر: تم خصم ٢٥٠٫٧٥ جنيه لدى سوبر ماركت",
            "250.75", "debit");
        check("balance is not the amount",
            "CIB: Purchase of EGP 250.00 at CARREFOUR. Available balance EGP 12,340.55",
            "250.00", "debit");

        // Still refused, and for the right reason.
        check("OTP (must be ignored)", "CIB: Your verification code is 123456. Do not share it.", null, null);
        check("InstaPay transfer with no direction",
            "InstaPay: تم تحويل 500 جنيه إلى AHMED من حسابك. رقم العملية IPN123456", null, null);
        check("USD purchase (must be ignored)", "CIB: Purchase of USD 40.00 at AMAZON", null, null);
        check("declined (must be ignored)", "Purchase EGP 200 declined", null, null);
        check("balance only (must be ignored)", "Balance EGP 50", null, null);
        check("two amounts (must be ignored)", "Purchase EGP 50 and fee EGP 2", null, null);
        check("zero (must be ignored)", "Purchase EGP 0", null, null);
        check("too large (must be ignored)", "Purchase EGP 1000001", null, null);
        check("wallet top-up (must be ignored)", "تم شحن المحفظة ودفع 100 جم", null, null);

        checkReview("Arabic debit with no amount", "تم خصم مبلغ غير معروف", true);
        checkReview("transfer with no direction", "تم تحويل 20 جم", false);

        // The key of a message never changes, so a recorded one is never offered again.
        String key = "a".repeat(64);
        checkSeen("nothing remembered yet", "", key, false);
        String list = BankSmsSeen.add("", key);
        checkSeen("remembered after recording", list, key, true);
        checkSeen("adding it again does not duplicate", BankSmsSeen.add(list, key), key, true);
        if (BankSmsSeen.add(list, key).split(",").length != 1) { fail++; System.out.println("FAIL  duplicate key stored twice"); } else pass++;
        StringBuilder full = new StringBuilder();
        for (int i = 0; i < BankSmsSeen.MAX + 5; i++) full = new StringBuilder(BankSmsSeen.add(full.toString(), String.format("%064d", i)));
        if (full.toString().split(",").length == BankSmsSeen.MAX) pass++; else { fail++; System.out.println("FAIL  seen list not capped"); }
        checkSeen("oldest key dropped once full", full.toString(), String.format("%064d", 0), false);
        checkSeen("newest key kept", full.toString(), String.format("%064d", BankSmsSeen.MAX + 4), true);

        String preview = BankSmsParser.preview(
            "Your card/account 7499 was credited by EGP2,000.00 on 13/12", 60);
        System.out.println("PREVIEW60 " + preview);

        System.out.println("pass=" + pass + " fail=" + fail);
        if (fail > 0) System.exit(1);
    }
}
