package com.masroofi.app;

import java.math.BigDecimal;

public final class BankSmsParserTest {
    static int pass = 0, fail = 0;

    static void check(String label, String body, String wantAmount, String wantMerchant) {
        BigDecimal amount = BankSmsParser.parse(body);
        String got = amount == null ? null : amount.toPlainString();
        String merchant = amount == null ? null : BankSmsParser.merchant(body);
        boolean okAmount = wantAmount == null ? got == null : wantAmount.equals(got);
        boolean okMerchant = wantMerchant == null || (merchant != null && merchant.toLowerCase().contains(wantMerchant.toLowerCase()));
        if (okAmount && okMerchant) {
            pass++;
            System.out.println("PASS  " + label + " -> " + got + " | " + merchant);
        } else {
            fail++;
            System.out.println("FAIL  " + label + " -> amount=" + got + " (want " + wantAmount + ") merchant=" + merchant + " (want " + wantMerchant + ")");
        }
    }

    public static void main(String[] args) {
        check("CIB english",
            "CIB: Purchase of EGP 250.00 at CARREFOUR on card ending 4321. Available balance EGP 12,340.55",
            "250.00", "CARREFOUR");
        check("CIB arabic",
            "البنك التجاري الدولي: تم خصم 1,250.50 جنيه من بطاقتك المنتهية بـ 4321 لدى AMAZON. الرصيد المتاح 8,500.00 جنيه",
            "1250.50", "AMAZON");
        check("NBE arabic",
            "البنك الأهلي المصري: تم خصم مبلغ 150.00 جنيه من حسابك رقم 1234567890 لدى TALABAT. رصيدك المتاح 5,000.00 جنيه",
            "150.00", "TALABAT");
        check("Vodafone Cash",
            "فودافون كاش: تم خصم 20 جنيه من محفظتك. رقم العملية 123456789. رصيدك الحالي 300 جنيه",
            "20", null);
        check("Etisalat Cash package",
            "اتصالات كاش: تم خصم 75.50 جنيه لشراء باقة إنترنت. رصيدك 120 جنيه",
            "75.50", null);
        check("Banque Misr POS",
            "بنك مصر: عملية شراء بمبلغ 320.00 جنيه لدى METRO MARKET باستخدام بطاقة تنتهي بـ 9988",
            "320.00", "METRO MARKET");
        check("Arabic-Indic digits",
            "بنك مصر: تم خصم ٢٥٠٫٧٥ جنيه لدى سوبر ماركت",
            "250.75", "سوبر ماركت");
        check("InstaPay transfer (must be ignored)",
            "InstaPay: تم تحويل 500 جنيه إلى AHMED من حسابك. رقم العملية IPN123456",
            null, null);
        check("OTP (must be ignored)",
            "CIB: Your verification code is 123456. Do not share it.",
            null, null);
        check("Refund (must be ignored)",
            "CIB: Refund of EGP 100.00 credited to your card ending 4321",
            null, null);
        check("ATM withdrawal (must be ignored)",
            "CIB: Withdrawal of EGP 2,000.00 from ATM 00123",
            null, null);
        check("USD purchase (must be ignored)",
            "CIB: Purchase of USD 40.00 at AMAZON",
            null, null);
        check("Deposit (must be ignored)",
            "البنك الأهلي المصري: تم إيداع 3,000.00 جنيه في حسابك",
            null, null);

        String[] previews = {
            "CIB: Purchase of EGP 250.00 at CARREFOUR on card ending 4321. Available balance EGP 12,340.55",
            "فودافون كاش: تم خصم 20 جنيه من محفظتك. رقم العملية 123456789. رصيدك الحالي 300 جنيه"
        };
        for (String preview : previews) System.out.println("PREVIEW " + BankSmsParser.preview(preview));

        System.out.println("pass=" + pass + " fail=" + fail);
        if (fail > 0) System.exit(1);
    }
}
