import { NextResponse, type NextRequest } from "next/server";
import { atualizarSessao } from "@/lib/supabase/proxy";

export async function middleware(request: NextRequest) {
  // TEMPORÁRIO (diagnóstico do erro 500 na Cloudflare): remover depois.
  if (request.nextUrl.pathname === "/diagnostico") {
    const tem = (v: string | undefined) => (v ? `sim (${v.length} caracteres)` : "NÃO");
    return new NextResponse(
      [
        `NEXT_PUBLIC_SUPABASE_URL: ${tem(process.env.NEXT_PUBLIC_SUPABASE_URL)}`,
        `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ${tem(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)}`,
        `SUPABASE_SECRET_KEY: ${tem(process.env.SUPABASE_SECRET_KEY)}`,
      ].join("\n"),
      { headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }
  try {
    return await atualizarSessao(request);
  } catch (e) {
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    return new NextResponse(`Erro no middleware: ${msg}`, {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}

export const config = {
  matcher: [
    // Tudo, menos arquivos estáticos e imagens.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|icon.png|apple-icon.png|logo.png|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
