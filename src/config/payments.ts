/**
 * Manual payment accounts now live in src/lib/site-config.ts (single source).
 * This file only re-exports them for existing imports.
 */
import { activePaymentMethods, siteConfig, type PaymentMethod } from "@/lib/site-config";

export const manualPaymentMethods = siteConfig.payments;
export const activeManualMethods = activePaymentMethods;
export type ManualMethodId = PaymentMethod["id"];
