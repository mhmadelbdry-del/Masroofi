import { Capacitor, registerPlugin } from "@capacitor/core";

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
  pending?: number;
  storageWarning?: boolean;
}
export interface BankSmsEntry {
  id: string;
  amount: string;
  occurredAt: string;
  categoryId: string;
  ownerKey: string;
  merchant?: string;
  sender?: string;
  review?: boolean;
  preview?: string;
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
  getStatus(): Promise<BankSmsStatus>;
  configure(options: { packages?: string[]; captureMode?: "sms" | "notifications"; senders: string[]; categoryId?: string; ownerKey: string }): Promise<{ saved?: number }>;
  scanInbox(): Promise<{ senders: BankSmsSender[]; scanned: number }>;
  getPending(options: { ownerKey: string }): Promise<{ entries: BankSmsEntry[] }>;
  acknowledge(options: { ownerKey: string; id: string }): Promise<void>;
  disable(): Promise<void>;
}
export const BankSms = registerPlugin<BankSmsApi>("BankSms");
export function bankSmsSupported() {
  return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("BankSms");
}
/** Every transaction waiting on the device for him to say yes and pick a name and a category. */
export async function listPendingBankSms(ownerKey: string): Promise<BankSmsEntry[]> {
  if (!bankSmsSupported()) return [];
  const status = await BankSms.getStatus();
  if (!status.enabled || status.ownerKey !== ownerKey) return [];
  const { entries } = await BankSms.getPending({ ownerKey });
  return entries.filter((entry) => entry.ownerKey === ownerKey);
}
