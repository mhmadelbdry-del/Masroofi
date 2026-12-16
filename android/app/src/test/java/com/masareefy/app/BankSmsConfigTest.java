package com.masareefy.app;

public final class BankSmsConfigTest {
    static int pass = 0, fail = 0;

    static void check(String label, String want, String[] senders, String owner, String category) {
        String got = BankSmsConfig.validate(senders, owner, category);
        if (want == null ? got == null : want.equals(got)) {
            pass++;
            System.out.println("PASS  " + label + " -> " + got);
        } else {
            fail++;
            System.out.println("FAIL  " + label + " -> got " + got + ", wanted " + want);
        }
    }

    public static void main(String[] args) {
        String owner = "{\"user-123\",\"house-456\",\"member-789\"}";
        // the real activation form: senders plus the account, no category at all
        check("senders only, no category", null, new String[]{"CIB", "NBE"}, owner, null);
        check("senders, empty category", null, new String[]{"CIB"}, owner, "");
        check("senders, uuid category still accepted", null, new String[]{"CIB"}, owner, "6f1b9c2e-3a4d-4f6a-9b8c-0d1e2f3a4b5c");
        check("no senders", "NO_SENDERS", new String[]{}, owner, null);
        check("null senders", "NO_SENDERS", null, owner, null);
        check("blank senders only", "NO_SENDERS", new String[]{"   ", ""}, owner, null);
        check("too many senders", "TOO_MANY_SENDERS", new String[21], owner, null);
        check("missing owner", "BAD_OWNER", new String[]{"CIB"}, null, null);
        check("blank owner", "BAD_OWNER", new String[]{"CIB"}, "   ", null);
        check("sender with star", "BAD_SENDER", new String[]{"CIB*"}, owner, null);
        check("sender too long", "BAD_SENDER", new String[]{"CIB" + "X".repeat(60)}, owner, null);
        check("bad category", "BAD_CATEGORY", new String[]{"CIB"}, owner, "not-a-uuid");
        check("blank entries dropped", null, new String[]{"CIB", "  ", "NBE"}, owner, null);

        String[] cleaned = BankSmsConfig.clean(new String[]{" CIB ", "", "NBE"});
        boolean ok = cleaned.length == 2 && "CIB".equals(cleaned[0]) && "NBE".equals(cleaned[1]);
        if (ok) { pass++; System.out.println("PASS  clean() trims and drops blanks"); }
        else { fail++; System.out.println("FAIL  clean() -> " + java.util.Arrays.toString(cleaned)); }

        System.out.println("pass=" + pass + " fail=" + fail);
        if (fail > 0) System.exit(1);
    }
}
