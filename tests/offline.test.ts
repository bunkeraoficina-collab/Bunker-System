// Modo offline: a OS aberta sem internet sobe uma vez só, no nome de quem a abriu, e a
// situação (última sincronização, falhas) fica registrada.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { OSPendente } from "@/lib/offline/banco-local";
import { quando, separarPorUsuario } from "@/lib/offline/fila";
import { enviarFila, novoEstado, type LojaFila } from "@/lib/offline/sincronizar";

type Linha = Record<string, unknown>;

/**
 * Supabase de mentira, só com o que o envio usa. `perderResposta` faz o próximo insert de OS
 * gravar no "servidor" e devolver erro de rede (a resposta se perdeu no caminho).
 */
function servidorFalso() {
  const tabelas: Record<string, Linha[]> = { clientes: [], motos: [], ordens_servico: [] };
  let numero = 100;
  const ctl = { perderResposta: false, cairNaMoto: false };
  const from = (tabela: string) => {
    const filtros: [string, unknown][] = [];
    let inserir: Linha | null = null;
    const achar = () => tabelas[tabela].filter((l) => filtros.every(([k, v]) => l[k] === v));
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (filtros.push([k, v]), q),
      limit: () => q,
      insert: (l: Linha) => ((inserir = l), q),
      maybeSingle: async () => ({ data: achar()[0] ?? null, error: null }),
      single: async () => {
        if (!inserir) return { data: achar()[0] ?? null, error: null };
        if (tabela === "motos" && ctl.cairNaMoto) return { data: null, error: { message: "Failed to fetch" } };
        const nova: Linha = { id: inserir.id ?? crypto.randomUUID(), ...inserir };
        if (tabelas[tabela].some((l) => l.id === nova.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
        if (tabela === "ordens_servico") nova.numero = ++numero;
        tabelas[tabela].push(nova);
        if (tabela === "ordens_servico" && ctl.perderResposta) {
          ctl.perderResposta = false;
          return { data: null, error: { message: "Failed to fetch" } };
        }
        return { data: nova, error: null };
      },
    };
    return q;
  };
  return { supabase: { from } as never, tabelas, ctl };
}

function lojaNaMemoria(itens: OSPendente[]): LojaFila & { itens: Map<string, OSPendente> } {
  const itensMap = new Map(itens.map((i) => [i.id, i]));
  return {
    itens: itensMap,
    listar: async () => [...itensMap.values()],
    salvar: async (os) => void itensMap.set(os.id, os),
    tirar: async (id) => void itensMap.delete(id),
  };
}

const ANA = "aaaaaaaa-0000-0000-0000-000000000001";
const BETO = "bbbbbbbb-0000-0000-0000-000000000002";

function pendente(provisorio: string, usuario_id?: string): OSPendente {
  return {
    id: crypto.randomUUID(),
    provisorio,
    criado_em: "2026-12-21T12:00:00.000Z",
    usuario_id,
    cliente: { nome: "Cliente Novo", telefone: "11999990000" },
    moto: { placa: "abc-1d23", modelo: "CG 160" },
  };
}

test("resposta perdida no envio: a OS aparece uma vez só, com o número definitivo", async () => {
  const { supabase, tabelas, ctl } = servidorFalso();
  const loja = lojaNaMemoria([pendente("P-1", ANA)]);
  ctl.perderResposta = true;

  const r1 = await enviarFila(supabase, loja, ANA);
  assert.equal(r1.comErro, 1);
  assert.equal(tabelas.ordens_servico.length, 1, "o servidor gravou a OS");
  assert.equal(loja.itens.size, 1, "mas o aparelho não soube e manteve na fila");
  assert.match([...loja.itens.values()][0].erro!, /conexão/);

  const r2 = await enviarFila(supabase, loja, ANA);
  assert.equal(r2.comErro, 0);
  assert.equal(tabelas.ordens_servico.length, 1, "reenviar não cria outra OS");
  assert.equal(tabelas.clientes.length, 1, "nem outro cliente");
  assert.equal(tabelas.motos.length, 1, "nem outra moto");
  assert.deepEqual(r2.enviadas.map((e) => [e.provisorio, e.numero]), [["P-1", 101]]);
  assert.equal(loja.itens.size, 0);
  assert.equal(tabelas.ordens_servico[0].observacoes, "Aberta sem internet (P-1).");
  assert.equal(tabelas.ordens_servico[0].aberta_em, "2026-12-21T12:00:00.000Z");
});

test("cair no meio (depois do cliente, antes da moto) e reenviar não duplica nada", async () => {
  const { supabase, tabelas, ctl } = servidorFalso();
  const loja = lojaNaMemoria([pendente("P-2", ANA)]);
  ctl.cairNaMoto = true;
  await enviarFila(supabase, loja, ANA);
  ctl.cairNaMoto = false;
  await enviarFila(supabase, loja, ANA);
  assert.equal(tabelas.clientes.length, 1);
  assert.equal(tabelas.motos.length, 1);
  assert.equal(tabelas.ordens_servico.length, 1);
  assert.equal(tabelas.motos[0].placa, "ABC1D23");
});

test("outra pessoa no mesmo aparelho: a fila fica com quem abriu a OS", async () => {
  const { supabase, tabelas } = servidorFalso();
  const daAna = pendente("P-3", ANA);
  const antiga = pendente("P-4"); // de antes desta versão, sem dono registrado
  const loja = lojaNaMemoria([daAna, antiga]);

  const r = await enviarFila(supabase, loja, BETO);
  assert.equal(r.deOutros, 1);
  assert.deepEqual(r.enviadas.map((e) => e.provisorio), ["P-4"]);
  assert.ok(loja.itens.has(daAna.id), "a OS da Ana continua guardada");
  assert.equal(tabelas.ordens_servico.length, 1);

  const r2 = await enviarFila(supabase, loja, ANA);
  assert.deepEqual(r2.enviadas.map((e) => e.provisorio), ["P-3"]);
  assert.equal(loja.itens.size, 0);
});

test("sem usuário logado nada é enviado, exceto OS antigas sem dono", () => {
  const { minhas, deOutros } = separarPorUsuario([pendente("P-5", ANA), pendente("P-6")], undefined);
  assert.deepEqual(minhas.map((m) => m.provisorio), ["P-6"]);
  assert.deepEqual(deOutros.map((m) => m.provisorio), ["P-5"]);
});

test("situação da sincronização: horário só avança quando tudo subiu", () => {
  const ok = novoEstado({}, { enviadas: [], comErro: 0, deOutros: 0 }, undefined, "2026-12-21T15:00:00Z");
  assert.deepEqual(ok, { ultima_ok: "2026-12-21T15:00:00Z", ultima_tentativa: "2026-12-21T15:00:00Z" });
  const falhou = novoEstado(ok, { enviadas: [], comErro: 2, deOutros: 0 }, undefined, "2026-12-21T16:00:00Z");
  assert.equal(falhou.ultima_ok, "2026-12-21T15:00:00Z");
  assert.match(falhou.erro!, /2 OS não subiram/);
  const semRede = novoEstado(ok, null, "Sem conexão", "2026-12-21T17:00:00Z");
  assert.equal(semRede.ultima_ok, "2026-12-21T15:00:00Z");
  assert.equal(semRede.erro, "Sem conexão");
});

test("horário mostrado no fuso de São Paulo", () => {
  const agora = new Date("2026-12-21T20:00:00Z"); // 17:00 em SP
  assert.equal(quando("2026-12-21T17:32:00Z", agora), "hoje 14:32");
  assert.equal(quando("2026-12-20T21:05:00Z", agora), "ontem 18:05");
  assert.equal(quando("2026-12-19T12:10:00Z", agora), "19/12 09:10");
  assert.equal(quando(undefined, agora), "nunca");
});
