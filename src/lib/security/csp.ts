const STRIPE_JS = "https://js.stripe.com https://*.js.stripe.com";
const STRIPE_HOOKS = "https://hooks.stripe.com";
const STRIPE_LINK = "https://link.com https://*.link.com";
const STORAGE = "https://*.s3.amazonaws.com https://*.r2.cloudflarestorage.com";

function getSupabaseOrigin(configuredUrl: string | undefined): string {
  if (configuredUrl) {
    try {
      const url = new URL(configuredUrl);
      if (url.protocol === "http:" || url.protocol === "https:")
        return url.origin;
    } catch {
      // Use the hosted Supabase domain when configuration is unavailable.
    }
  }
  return "https://*.supabase.co";
}

/** Build the browser policy for Next's response headers. */
export function buildContentSecurityPolicy(
  environment: string | undefined,
  supabaseUrl?: string,
): string {
  const isDev = environment === "development";
  const supabase = getSupabaseOrigin(supabaseUrl);
  const devSockets = isDev
    ? " ws://localhost:* ws://127.0.0.1:* wss://localhost:* wss://127.0.0.1:*"
    : "";

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://static.cloudflareinsights.com ${STRIPE_JS}`,
    `connect-src 'self' ${supabase} wss://*.supabase.co https://api.resend.com ${STORAGE} https://cloudflareinsights.com https://api.stripe.com ${STRIPE_HOOKS} ${STRIPE_LINK}${devSockets}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase} ${STORAGE} https://*.stripe.com https://*.link.com`,
    "font-src 'self'",
    `frame-src ${STRIPE_JS} ${STRIPE_HOOKS} ${STRIPE_LINK}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
