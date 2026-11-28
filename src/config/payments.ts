/**
 * Manual payment accounts (bKash/Nagad/Rocket) come from the site settings:
 * defaults in src/lib/site-config.ts, editable in Admin > Site Settings.
 */
import { getSiteConfig } from "@/lib/site-settings";
import type { PaymentMethod } from "@/lib/site-config";

export type ManualMethodId = PaymentMethod["id"];

/** Payment methods that have a number set (current settings). */
export async function getActivePaymentMethods(): Promise<PaymentMethod[]> {
  return (await getSiteConfig()).links.activePaymentMethods;
}
