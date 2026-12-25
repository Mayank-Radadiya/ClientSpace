// src/lib/stripe/server.ts
// Singleton Stripe client — server-side ONLY.
// Never import this file from a "use client" component.
// STRIPE_SECRET_KEY must never be exposed to the browser.

import Stripe from "stripe";

let client: Stripe | undefined;

/** Return the server-side Stripe client on first use. */
export function getStripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("[stripe/server] STRIPE_SECRET_KEY is not set.");
    client = new Stripe(key, {
      apiVersion: "2026-05-27.dahlia",
      typescript: true,
      telemetry: false,
    });
  }
  return client;
}

export const stripe = new Proxy({} as Stripe, {
  get(_target, property) {
    const instance = getStripe();
    const value: unknown = Reflect.get(instance, property);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
