import { test } from "node:test";
import assert from "node:assert/strict";
import { agrupar, situacaoNaTela, totaisPrevistos, type Recebivel } from "../src/lib/recebiveis.ts";

const r = (p: Partial<Recebivel>): Recebivel => ({
  id: "x", lancamento_id: "l", maquina_id: null, forma: "credito", bandeira: null, parcela: 1, parcelas: 1,
  venda_em: "2026-12-01", previsto_para: "2026-12-22", valor_bruto: 100, taxa: 3, valor_liquido: 97,
  situacao: "previsto", liquidado_em: null, observacao: null, ...p,
});

test("agrupa por bandeira somando em centavos (0,1 + 0,2 = 0,3)", () => {
  const g = agrupar([
    r({ bandeira: "Visa", valor_bruto: 0.1, taxa: 0, valor_liquido: 0.1 }),
    r({ bandeira: "Visa", valor_bruto: 0.2, taxa: 0, valor_liquido: 0.2 }),
    r({ bandeira: "Elo", valor_bruto: 1, taxa: 0.5, valor_liquido: 0.5 }),
  ], (x) => x.bandeira ?? "Sem bandeira");
  assert.deepEqual(g.map((x) => [x.chave, x.liquido, x.quantidade]), [["Elo", 0.5, 1], ["Visa", 0.3, 2]]);
});

test("previsto com data passada aparece como atrasado", () => {
  assert.equal(situacaoNaTela(r({ previsto_para: "2026-12-20" }), "2026-12-21"), "atrasado");
  assert.equal(situacaoNaTela(r({ previsto_para: "2026-12-21" }), "2026-12-21"), "previsto");
  assert.equal(situacaoNaTela(r({ previsto_para: "2026-12-01", situacao: "liquidado" }), "2026-12-21"), "liquidado");
});

test("totais: só previstos; atrasado e próximos 7 dias separados", () => {
  const t = totaisPrevistos([
    r({ previsto_para: "2026-12-10", valor_liquido: 10 }),
    r({ previsto_para: "2026-12-23", valor_liquido: 20 }),
    r({ previsto_para: "2027-01-20", valor_liquido: 40 }),
    r({ previsto_para: "2026-12-23", valor_liquido: 99, situacao: "liquidado" }),
  ], "2026-12-21", "2026-12-28");
  assert.deepEqual(t, { total: 70, atrasado: 10, semana: 20, nAtrasado: 1 });
});
