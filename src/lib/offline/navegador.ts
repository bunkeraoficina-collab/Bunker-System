import { criarClienteNavegador } from "@/lib/supabase/client";
import {
  gravarCache,
  lerCache,
  listarFila,
  salvarNaFila,
  tirarDaFila,
  type EstadoSinc,
  type UsuarioLocal,
} from "./banco-local";
import { mensagemDeErro } from "./fila";
import { enviarFila, novoEstado, type LojaFila, type ResultadoEnvio } from "./sincronizar";

export const lojaDoAparelho: LojaFila = { listar: listarFila, salvar: salvarNaFila, tirar: tirarDaFila };

/**
 * Uma rodada completa: descobre quem está logado, envia as OS dessa pessoa, baixa a cópia
 * de clientes e motos e grava a situação (horário da última sincronização e erro).
 */
export async function sincronizarAgora(): Promise<{ resultado: ResultadoEnvio | null; estado: EstadoSinc }> {
  const supabase = criarClienteNavegador();
  const agora = new Date().toISOString();
  const anterior = (await lerCache<EstadoSinc>("sinc")) ?? {};
  let resultado: ResultadoEnvio | null = null;
  let erro: string | undefined;
  try {
    const { data: sessao } = await supabase.auth.getSession();
    const id = sessao.session?.user.id;
    if (!id) throw new Error("Sessão expirada: entre de novo para enviar.");

    const guardado = await lerCache<UsuarioLocal>("usuario");
    if (guardado?.id !== id) {
      const { data } = await supabase.from("usuarios").select("nome").eq("id", id).maybeSingle();
      await gravarCache("usuario", { id, nome: (data as { nome?: string } | null)?.nome ?? "" } satisfies UsuarioLocal);
    }

    resultado = await enviarFila(supabase, lojaDoAparelho, id);

    const [c, m] = await Promise.all([
      supabase.from("clientes").select("id, nome, telefone").eq("ativo", true).order("nome").limit(5000),
      supabase.from("motos").select("id, cliente_id, placa, modelo, marca").limit(10000),
    ]);
    if (c.error) throw c.error;
    if (m.error) throw m.error;
    await gravarCache("clientes", c.data);
    await gravarCache("motos", m.data);
    await gravarCache("atualizado_em", agora);
  } catch (e) {
    erro = mensagemDeErro(e);
  }
  const estado = novoEstado(anterior, resultado, erro, agora);
  await gravarCache("sinc", estado);
  return { resultado, estado };
}
