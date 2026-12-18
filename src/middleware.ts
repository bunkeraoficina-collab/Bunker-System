import { NextResponse, type NextRequest } from "next/server";
import { atualizarSessao } from "@/lib/supabase/proxy";
import { montarCSP } from "@/lib/seguranca/cabecalhos";

export async function middleware(request: NextRequest) {
  // Nonce novo a cada página: só os scripts do próprio sistema rodam (CSP).
  const nonce = btoa(crypto.randomUUID());
  const csp = montarCSP(nonce, process.env.NODE_ENV === "development");
  const cabecalhos = new Headers(request.headers);
  cabecalhos.set("x-nonce", nonce);
  cabecalhos.set("Content-Security-Policy", csp);

  let response: NextResponse;
  try {
    response = await atualizarSessao(request, cabecalhos);
  } catch {
    // Nunca devolver detalhes internos do erro para quem acessa.
    response = new NextResponse("Erro interno. Tente de novo em instantes.", {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  response.headers.set("Content-Security-Policy", csp);
  // Link do cliente (/o/<token>): o endereço não pode vazar para outros sites.
  if (request.nextUrl.pathname.startsWith("/o/")) {
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
}

export const config = {
  matcher: [
    // Tudo, menos arquivos estáticos e imagens.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|icon.png|apple-icon.png|logo.png|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
