import { criarClienteNavegador } from "@/lib/supabase/client";
import { gravarCache, listarFila, normalizarPlaca, salvarNaFila, tirarDaFila, type OSPendente } from "./banco-local";

export type ResultadoEnvio = { enviadas: { provisorio: string; numero: number; os_id: string }[]; comErro: number };

/** Baixa clientes e motos para escolher na OS offline. */
export async function atualizarCache() {
  const supabase = criarClienteNavegador();
  const [{ data: clientes }, { data: motos }] = await Promise.all([
    supabase.from("clientes").select("id, nome, telefone").eq("ativo", true).order("nome").limit(5000),
    supabase.from("motos").select("id, cliente_id, placa, modelo, marca").limit(10000),
  ]);
  if (clientes) await gravarCache("clientes", clientes);
  if (motos) await gravarCache("motos", motos);
  await gravarCache("atualizado_em", new Date().toISOString());
}

/** Manda para o servidor as OS abertas sem internet. Seguro para rodar de novo se cair no meio. */
export async function enviarFila(): Promise<ResultadoEnvio> {
  const supabase = criarClienteNavegador();
  const fila = (await listarFila()).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const res: ResultadoEnvio = { enviadas: [], comErro: 0 };

  for (const p of fila) {
    const item: OSPendente = { ...p, erro: undefined };
    try {
      // 1. Cliente: escolhido da lista, achado pelo telefone ou criado.
      if (!item.cliente_id) {
        if (item.cliente.id) item.cliente_id = item.cliente.id;
        else {
          const tel = item.cliente.telefone?.trim() || null;
          let achado: string | undefined;
          if (tel) {
            const { data } = await supabase.from("clientes").select("id").eq("telefone", tel).limit(1).maybeSingle();
            achado = data?.id;
          }
          if (!achado) {
            const { data, error } = await supabase.from("clientes").insert({ nome: item.cliente.nome, telefone: tel }).select("id").single();
            if (error) throw error;
            achado = data.id;
          }
          item.cliente_id = achado;
        }
        await salvarNaFila(item);
      }

      // 2. Moto: escolhida, achada pela placa ou criada.
      if (!item.moto_id) {
        if (item.moto.id) item.moto_id = item.moto.id;
        else {
          const placa = normalizarPlaca(item.moto.placa);
          const { data: existente } = await supabase.from("motos").select("id, cliente_id").eq("placa", placa).maybeSingle();
          if (existente) {
            if (existente.cliente_id !== item.cliente_id) throw new Error(`A placa ${placa} já está cadastrada em outro cliente.`);
            item.moto_id = existente.id;
          } else {
            const { data, error } = await supabase
              .from("motos")
              .insert({ cliente_id: item.cliente_id, placa, modelo: item.moto.modelo, marca: item.moto.marca || null })
              .select("id")
              .single();
            if (error) throw error;
            item.moto_id = data.id;
          }
        }
        await salvarNaFila(item);
      }

      // 3. A OS em si, com a data/hora em que foi aberta offline.
      if (!item.os_id) {
        const { data, error } = await supabase
          .from("ordens_servico")
          .insert({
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
        if (error) throw error;
        item.os_id = data.id;
        item.numero = data.numero;
        await salvarNaFila(item);
      }

      await tirarDaFila(item.id);
      res.enviadas.push({ provisorio: item.provisorio, numero: item.numero!, os_id: item.os_id! });
    } catch (e) {
      item.erro = (e as { message?: string })?.message ?? "Erro ao enviar.";
      await salvarNaFila(item);
      res.comErro++;
    }
  }
  return res;
}
