const dateFormatter = {
  short: new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }),
  long: new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }),
};

export function formatPortalDate(
  value: Date | string,
  style: keyof typeof dateFormatter = "short",
) {
  return dateFormatter[style].format(new Date(value));
}

/** Portal date columns use a shared UTC calendar boundary across SSR and browsers. */
export function isPastPortalDate(value: Date | string, today: Date | string) {
  const due =
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : value.slice(0, 10);
  const current =
    today instanceof Date
      ? today.toISOString().slice(0, 10)
      : today.slice(0, 10);
  return due < current;
}
