/** Security headers for every page. The public business page at /site and the chat window at /chat may be embedded by their owner. */
export function securityHeaders({ dev = false, supabaseUrl }: { dev?: boolean; supabaseUrl?: string } = {}) {
  let supabase = "https://*.supabase.co wss://*.supabase.co";
  if (supabaseUrl) {
    try {
      const { origin } = new URL(supabaseUrl);
      supabase += ` ${origin} ${origin.replace(/^http/, "ws")}`;
    } catch {
      // A malformed address must not stop the build. The default covers hosted Supabase.
    }
  }

  const csp = (frameAncestors: string) =>
    [
      "default-src 'self'",
      // Facebook is needed for the WhatsApp Business signup window.
      `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} https://connect.facebook.net`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "media-src 'self' blob: https:",
      `connect-src 'self' ${supabase} https://graph.facebook.com https://www.facebook.com https://connect.facebook.net${dev ? " ws:" : ""}`,
      "frame-src https://www.facebook.com https://web.facebook.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
      `frame-ancestors ${frameAncestors}`,
    ].join("; ");

  const shared = [
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ];

  return [
    {
      source: "/((?!site/|chat/).*)",
      headers: [...shared, { key: "Content-Security-Policy", value: csp("'none'") }, { key: "X-Frame-Options", value: "DENY" }],
    },
    ...["/site/:path*", "/chat/:path*"].map((source) => ({ source, headers: [...shared, { key: "Content-Security-Policy", value: csp("*") }] })),
  ];
}
