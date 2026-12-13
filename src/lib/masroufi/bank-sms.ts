import { Capacitor, registerPlugin } from "@capacitor/core";
import { bankSmsRecordedKeys } from "./queries";

export interface BankSmsStatus {
  enabled?: boolean;
  captureModes?: string[];
  captureMode?: "sms" | "notifications";
  notificationAccess?: boolean;
  packages?: string[];
  notificationApps?: {packageName:string;label:string}[];
  ownerKey?: string;
  categoryId?: string;
  senders?: string[];
  granted?: boolean;
  readGranted?: boolean;
  pending?: number;
  storageWarning?: boolean;
  /** What the phone did with the last bank message it received, and where it came from. */
  lastEvent?: { at?: number; sender?: string; outcome?: string; detail?: string; source?: string };
}
export interface BankSmsEntry {
  id: string;
  amount: string;
  /** «debit» when the money left the account, «credit» when it came in. Empty when unreadable. */
  kind?: "debit" | "credit" | "";
  occurredAt: string;
  categoryId: string;
  ownerKey: string;
  merchant?: string;
  sender?: string;
  review?: boolean;
  preview?: string;
  /** He already tapped «سجّلها» on the notification while the app was closed. */
  accepted?: boolean;
}
export interface BankSmsRecent {
  /** When the phone received it. */
  at: number;
  sender: string;
  /** The first 60 characters, with long numbers masked. */
  preview: string;
  amount: string;
  kind: "debit" | "credit" | "";
  /** The same key the phone uses for this message, so the app can tell if it was already recorded. */
  key: string;
}
/** A sender found by reading the inbox on the device: how much it writes, and what one of its messages looks like. */
export interface BankSmsSender {
  address: string;
  count: number;
  bankCount: number;
  debitCount: number;
  score: number;
  sample: string;
  amount: string;
  merchant: string;
}
interface BankSmsApi {
  requestAccess(options?: {captureMode?: "sms" | "notifications"}): Promise<{ granted: boolean }>;
  requestNotifications(): Promise<void>;
  requestReadAccess(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  processLatest(): Promise<{ outcome: string; sender?: string; preview?: string; amount?: string; at?: number }>;
  getStatus(): Promise<BankSmsStatus>;
  configure(options: { packages?: string[]; captureMode?: "sms" | "notifications"; senders: string[]; categoryId?: string; ownerKey: string }): Promise<{ saved?: number }>;
  /** Reads the inbox on the device. `days` is the period picked on the screen (default 30). */
  scanInbox(options?: { days?: number; apply?: boolean }): Promise<{
    senders: BankSmsSender[];
    scanned: number;
    newest?: { at?: number; sender?: string; preview?: string; parsed?: boolean; allowed?: boolean };
    /** The newest message from a sender he actually picked. */
    picked?: { at?: number; sender?: string; preview?: string; parsed?: boolean; kind?: "debit" | "credit" | "" };
    /** Present when the scan was asked to process the newest picked message. */
    applied?: { outcome: string; sender?: string; amount?: string; at?: number; preview?: string; kind?: "debit" | "credit" | "" };
    /** The newest bank messages the scan read: the screen lists them together. */
    recent?: BankSmsRecent[];
  }>;
  /** The transaction the notification opened the app for, handed over once. */
  takeLaunch(): Promise<{ id: string; amount?: string; kind?: "debit" | "credit" | ""; sender?: string; merchant?: string; occurredAt?: string; accepted?: boolean }>;
  getPending(options: { ownerKey: string }): Promise<{ entries: BankSmsEntry[] }>;
  acknowledge(options: { ownerKey: string; id: string }): Promise<void>;
  clearQueue(): Promise<{ cleared: number }>;
  disable(): Promise<void>;
}
export const BankSms = registerPlugin<BankSmsApi>("BankSms");
export function bankSmsSupported() {
  return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("BankSms");
}

/**
 * The transaction «سجّلها» on the notification opened the app for, or null when there
 * is none, this is the browser, or the installed build does not know the method yet.
 */
export async function takeLaunchTarget(): Promise<{ id: string; amount?: string; kind?: string } | null> {
  if (!bankSmsSupported()) return null;
  try {
    const target = await BankSms.takeLaunch();
    return target && target.id ? target : null;
  } catch {
    return null;
  }
}

/** «امسح رسائلي»: clears what the app stored on the phone. Recorded expenses are untouched. */
export async function clearStoredBankSms(): Promise<number> {
  if (!bankSmsSupported()) return 0;
  const result = await BankSms.clearQueue();
  return Number(result?.cleared ?? 0);
}
/**
 * Every transaction waiting on the device for him to say yes and pick a name and a category.
 * One that is already recorded (as an expense or as income) is acknowledged on the phone and
 * never shown again, so a message he already dealt with cannot ask him twice.
 */
export async function listPendingBankSms(ownerKey: string): Promise<BankSmsEntry[]> {
  if (!bankSmsSupported()) return [];
  const status = await BankSms.getStatus();
  if (!status.enabled || status.ownerKey !== ownerKey) return [];
  const { entries } = await BankSms.getPending({ ownerKey });
  const mine = entries.filter((entry) => entry.ownerKey === ownerKey);
  if (mine.length === 0) return mine;
  try {
    const { keys } = await bankSmsRecordedKeys({
      data: {
        ownerKey,
        entries: mine.map((entry) => ({
          key: entry.id,
          amount: entry.amount ? Number(entry.amount) : undefined,
          occurredAt: entry.occurredAt || undefined,
        })),
      },
    });
    const done = new Set(keys);
    if (done.size === 0) return mine;
    for (const entry of mine) if (done.has(entry.id)) void BankSms.acknowledge({ ownerKey, id: entry.id });
    return mine.filter((entry) => !done.has(entry.id));
  } catch {
    return mine;
  }
}
