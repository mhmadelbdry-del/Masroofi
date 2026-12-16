package com.masareefy.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * The two buttons on the bank-message notification. They work while the app is
 * closed: "سجّلها" marks the queued transaction as confirmed so the app records
 * it without asking again, "تجاهلها" drops it from the queue. Neither one starts
 * an activity, which Android 10+ forbids from the background.
 */
public class BankSmsActionReceiver extends BroadcastReceiver {
    static final String ACTION_ACCEPT = "com.masareefy.app.BANK_SMS_ACCEPT";
    static final String ACTION_DISMISS = "com.masareefy.app.BANK_SMS_DISMISS";
    static final String EXTRA_ID = "entry_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        String id = intent.getStringExtra(EXTRA_ID);
        if (action == null || id == null || id.isEmpty()) return;
        try {
            if (ACTION_ACCEPT.equals(action)) {
                BankSmsStore.markAccepted(context, id);
            } else if (ACTION_DISMISS.equals(action)) {
                BankSmsStore.drop(context, id);
            }
        } catch (Exception ignored) {
            BankSmsStore.error(context);
        }
        BankSmsReceiver.cancel(context, id);
    }
}
