import { test } from "node:test";
import assert from "node:assert/strict";
import { sugerirLancamentos, sugerirRecebiveis, type LancamentoCandidato } from "../src/lib/conciliacao.ts";

const l = (p: Partial<LancamentoCandidato>): LancamentoCandidato => ({
  id: "a", tipo: "entrada", descricao: "", valor: 100, taxa_cartao: 0, pago_em: "2026-12-15", vencimento: "2026-12-15", forma: "pix", ...p,
});

test("lançamentos: mesmo valor e sentido, mais perto primeiro, sem os já casados", () => {
  const lista = [
    l({ id: "longe", pago_em: "2026-12-01" }),
    l({ id: "perto", pago_em: "2026-12-16" }),
    l({ id: "saida", tipo: "saida" }),
    l({ id: "outro", valor: 100.01 }),
    l({ id: "casado", pago_em: "2026-12-15" }),
    l({ id: "muito longe", pago_em: "2026-11-01" }),
  ];
  assert.deepEqual(sugerirLancamentos({ data: "2026-12-15", valor: 100 }, lista, new Set(["casado"])).map((x) => x.id), ["perto", "longe"]);
  assert.deepEqual(sugerirLancamentos({ data: "2026-12-15", valor: -100 }, lista, new Set()).map((x) => x.id), ["saida"]);
});

test("lançamento em aberto usa o vencimento; entrada desconta a taxa da máquina", () => {
  const lista = [l({ id: "aberto", pago_em: null, vencimento: "2026-12-14" }), l({ id: "cartao", valor: 100, taxa_cartao: 3 })];
  assert.deepEqual(sugerirLancamentos({ data: "2026-12-15", valor: 100 }, lista, new Set()).map((x) => x.id), ["aberto"]);
  assert.deepEqual(sugerirLancamentos({ data: "2026-12-15", valor: 97 }, lista, new Set()).map((x) => x.id), ["cartao"]);
});

test("recebíveis: valor único e soma do dia (por máquina e de todas)", () => {
  const recs = [
    { id: "r1", maquina_id: "m1", previsto_para: "2026-12-15", valor_liquido: 98 },
    { id: "r2", maquina_id: "m1", previsto_para: "2026-12-15", valor_liquido: 49 },
    { id: "r3", maquina_id: "m2", previsto_para: "2026-12-15", valor_liquido: 10 },
  ];
  assert.deepEqual(sugerirRecebiveis({ data: "2026-12-15", valor: 147 }, recs).map((s) => s.ids.sort()), [["r1", "r2"]]);
  assert.deepEqual(sugerirRecebiveis({ data: "2026-12-16", valor: 157 }, recs).map((s) => s.ids.sort()), [["r1", "r2", "r3"]]);
  assert.deepEqual(sugerirRecebiveis({ data: "2026-12-15", valor: 98 }, recs).map((s) => s.ids), [["r1"]]);
  assert.deepEqual(sugerirRecebiveis({ data: "2026-12-30", valor: 98 }, recs), []);
  assert.deepEqual(sugerirRecebiveis({ data: "2026-12-15", valor: -98 }, recs), []);
});
