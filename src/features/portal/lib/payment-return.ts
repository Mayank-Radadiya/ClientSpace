export function paymentReturnUrl(origin: string, invoiceId: string) {
  return new URL(
    `/portal/invoices/${encodeURIComponent(invoiceId)}?payment=return`,
    origin,
  ).href;
}

/** Accept only a return for the intent attached to the authorized invoice. */
export function isPaymentReturn(
  marker: string | undefined,
  returnedIntentId: string | undefined,
  savedIntentId: string | null,
) {
  return (
    (marker === "return" || marker === "success") &&
    Boolean(savedIntentId && returnedIntentId === savedIntentId)
  );
}
