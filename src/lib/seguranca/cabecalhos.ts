/**
 * Cabeçalhos de segurança do site (valem para todas as páginas).
 * A CSP é montada a cada página no middleware, com um nonce novo.
 */

/** Endereço do Supabase (o navegador só fala com ele no envio das OS feitas sem internet). */
function origemSupabase(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
}

export function montarCSP(nonce: string, dev = false): string {
  const supabase = origemSupabase();
  const ws = supabase.replace(/^https:/, "wss:");
  return [
    "default-src 'self'",
    // Só scripts com o nonce desta página (e os que eles carregarem). Nada de script de fora.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Estilo inline é usado pelos gráficos e barras; não executa código.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${supabase ? ` ${supabase} ${ws}` : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Cabeçalhos fixos (next.config.ts e public/_headers). */
export const CABECALHOS_FIXOS: { key: string; value: string }[] = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];
