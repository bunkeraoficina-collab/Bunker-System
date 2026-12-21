import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Login, o link do orçamento que o cliente abre (/o/<token>) e a cópia automática
 * (chamada pelo próprio Worker com a chave secreta; a rota confere).
 */
const ROTAS_PUBLICAS = ["/login", "/o/", "/api/copia-automatica"];

/** Renova a sessão a cada requisição e manda quem não está logado para /login. */
export async function atualizarSessao(request: NextRequest, cabecalhos: Headers = request.headers) {
  const seguir = () => NextResponse.next({ request: { headers: cabecalhos } });
  let response = seguir();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          // Repassa os cookies renovados para a página que vai ser montada.
          cabecalhos.set("cookie", request.cookies.toString());
          response = seguir();
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Não colocar código entre createServerClient e getClaims.
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims);
  const caminho = request.nextUrl.pathname;
  const publica = ROTAS_PUBLICAS.some((r) => caminho.startsWith(r));

  if (!logado && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Verificação em duas etapas ligada e o código ainda não digitado nesta sessão: só a tela do código.
  if (logado && !publica) {
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.currentLevel === "aal1" && nivel.nextLevel === "aal2") {
      const url = request.nextUrl.clone();
      url.pathname = "/login/codigo";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  if (logado && caminho === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
