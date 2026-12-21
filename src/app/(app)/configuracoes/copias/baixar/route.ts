import { armazenamento } from "@/lib/copias/gerar";
import { nomeValido } from "@/lib/copias/regras";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

/** Baixa uma cópia guardada no R2. Só o dono; cada download fica registrado (quem e quando). */
export async function GET(request: Request) {
  const u = await usuarioAtual();
  if (u.perfil !== "dono") return new Response("Só o dono baixa as cópias.", { status: 403 });
  const arquivo = new URL(request.url).searchParams.get("arquivo") ?? "";
  if (!nomeValido(arquivo)) return new Response("Arquivo inválido.", { status: 400 });

  const r2 = armazenamento();
  if (!r2) return new Response("Armazenamento ainda não ligado.", { status: 503 });
  const objeto = await r2.get(arquivo);
  if (!objeto) return new Response("Cópia não encontrada.", { status: 404 });

  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("copias_baixadas").insert({ arquivo, origem: "copia" });
  // Sem registro, sem download: quem baixou precisa ficar anotado.
  if (error) return new Response("Não deu para registrar o download. Tente de novo.", { status: 500 });

  return new Response(objeto.body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(objeto.size),
      "Content-Disposition": `attachment; filename="bunker-${arquivo.replace("/", "-")}"`,
      "Cache-Control": "no-store",
    },
  });
}
