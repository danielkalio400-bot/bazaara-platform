import type { PaymentProviderAdapter } from "./provider.js";
import { PaystackProvider, paystackConfigured } from "./paystack.js";

import { MonnifyProvider, monnifyConfigured, monnifyMethods } from "./monnify.js";
const monnify = new MonnifyProvider();

const paystack = new PaystackProvider();

export function paymentProvider(key: string): PaymentProviderAdapter | null {
  if (key.toUpperCase() === "MONNIFY" && monnifyConfigured()) return monnify;
  if (key.toUpperCase() === "PAYSTACK" && paystackConfigured()) return paystack;
  return null;
}

export function paymentProviderCapabilities() {
  return {
    MONNIFY: {configured:monnifyConfigured(), methods:monnifyMethods},
    PAYSTACK: {
      configured: paystackConfigured(),
      methods: ["PAYSTACK_CARD", "PAYSTACK_BANK"],
    },
  } as const;
}
