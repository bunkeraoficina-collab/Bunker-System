import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarPlaca, type EstadoSinc, type OSPendente, type UsuarioLocal } from "./banco-local";
import { mensagemDeErro, separarPorUsuario } from "./fila";

export type ResultadoEnvio = {
  enviadas: { provisorio: string; numero: number; os_id: string }[];
  comErro: number;
  /** OS de outra pessoa que abriu neste aparelho: esperam ela entrar de novo. */
  deOutros: number;
};

/** O que o envio usa do aparelho. Separado para testar sem navegador. */
export type LojaFila = {
  listar: () => Promise<OSPendente[]>;
  salvar: (os: OSPendente) => Promise<unknown>;
  tirar: (id: string) => Promise<unknown>;
};

type Cliente = Pick<SupabaseClient, "from">;

/** Busca uma linha pelo id; devolve null se não existe. */
async function porId<T>(supabase: Cliente, tabela: string, id: string, colunas: string): Promise<T | null> {
  const { data, error } = await supabase.from(tabela).select(colunas).eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as T) ?? null;
}

/**
 * Manda para o servidor as OS abertas sem internet pelo usuário logado.
 * Seguro para rodar de novo se a conexão cair no meio: a OS usa o id local como id no
 * servidor, então se o primeiro envio chegou e a resposta se perdeu, o segundo acha a
 * mesma OS em vez de criar outra (a OS aparece uma vez só, com o número definitivo).
 */
export async function enviarFila(supabase: Cliente, loja: LojaFila, usuarioId: string | undefined, agora = () => new Date().toISOString()): Promise<ResultadoEnvio> {
  const fila = (await loja.listar()).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const { minhas, deOutros } = separarPorUsuario(fila, usuarioId);
  const res: ResultadoEnvio = { enviadas: [], comErro: 0, deOutros: deOutros.length };

  for (const p of minhas) {
    const item: OSPendente = { ...p, erro: undefined, usuario_id: p.usuario_id ?? usuarioId, tentativas: (p.tentativas ?? 0) + 1, ultima_tentativa: agora() };
    try {
      // 1. Cliente: escolhido da lista, achado pelo telefone ou criado.
      if (!item.cliente_id) {
        if (item.cliente.id) item.cliente_id = item.cliente.id;
        else {
          const tel = item.cliente.telefone?.trim() || null;
          let achado: string | undefined;
          if (tel) {
            const { data, error } = await supabase.from("clientes").select("id").eq("telefone", tel).limit(1).maybeSingle();
            if (error) throw error;
            achado = (data as { id: string } | null)?.id;
          }
          if (!achado) {
            const { data, error } = await supabase.from("clientes").insert({ nome: item.cliente.nome, telefone: tel }).select("id").single();
            if (error) throw error;
            achado = (data as { id: string }).id;
          }
          item.cliente_id = achado;
        }
        await loja.salvar(item);
      }

      // 2. Moto: escolhida, achada pela placa ou criada.
      if (!item.moto_id) {
        if (item.moto.id) item.moto_id = item.moto.id;
        else {
          const placa = normalizarPlaca(item.moto.placa);
          const { data: existente, error: erroBusca } = await supabase.from("motos").select("id, cliente_id").eq("placa", placa).maybeSingle();
          if (erroBusca) throw erroBusca;
          const ex = existente as { id: string; cliente_id: string } | null;
          if (ex) {
            if (ex.cliente_id !== item.cliente_id) throw new Error(`A placa ${placa} já está cadastrada em outro cliente.`);
            item.moto_id = ex.id;
          } else {
            const { data, error } = await supabase
              .from("motos")
              .insert({ cliente_id: item.cliente_id, placa, modelo: item.moto.modelo, marca: item.moto.marca || null })
              .select("id")
              .single();
            if (error) throw error;
            item.moto_id = (data as { id: string }).id;
          }
        }
        await loja.salvar(item);
      }

      // 3. A OS, com o id local e a data/hora em que foi aberta offline.
      if (!item.os_id) {
        let os = await porId<{ id: string; numero: number }>(supabase, "ordens_servico", item.id, "id, numero");
        if (!os) {
          const { data, error } = await supabase
            .from("ordens_servico")
            .insert({
              id: item.id,
              cliente_id: item.cliente_id,
              moto_id: item.moto_id,
              km_entrada: item.km_entrada ?? null,
              defeito_relatado: item.defeito_relatado || null,
              previsao: item.previsao || null,
              aberta_em: item.criado_em,
              observacoes: `Aberta sem internet (${item.provisorio}).`,
            })
            .select("id, numero")
            .single();
          if (error) {
            // Chave repetida: um envio anterior chegou e a resposta se perdeu.
            if ((error as { code?: string }).code !== "23505") throw error;
            os = await porId(supabase, "ordens_servico", item.id, "id, numero");
            if (!os) throw error;
          } else os = data as { id: string; numero: number };
        }
        item.os_id = os.id;
        item.numero = os.numero;
        await loja.salvar(item);
      }

      await loja.tirar(item.id);
      res.enviadas.push({ provisorio: item.provisorio, numero: item.numero!, os_id: item.os_id! });
    } catch (e) {
      item.erro = mensagemDeErro(e);
      await loja.salvar(item);
      res.comErro++;
    }
  }
  return res;
}

/** Resultado da rodada para gravar no aparelho. */
export function novoEstado(anterior: EstadoSinc, r: ResultadoEnvio | null, erroGeral: string | undefined, agora: string): EstadoSinc {
  if (erroGeral) return { ...anterior, ultima_tentativa: agora, erro: erroGeral };
  if (r && r.comErro > 0) return { ...anterior, ultima_tentativa: agora, erro: `${r.comErro} OS não ${r.comErro === 1 ? "subiu" : "subiram"}. Veja o motivo na lista.` };
  return { ultima_ok: agora, ultima_tentativa: agora };
}

export type { UsuarioLocal };
