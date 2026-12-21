// Testes dos cálculos de dinheiro (itens 10 e 11 da auditoria de 21/12/2026).
// Rodar: node --test tests/unit/
import { test } from "node:test";
import assert from "node:assert/strict";
import { centavos, dividirEmParcelas, somarMeses } from "../../src/lib/dinheiro.ts";

test("R$ 100 em 3 parcelas fecha em 33,34 + 33,33 + 33,33", () => {
  assert.deepEqual(dividirEmParcelas(100, 3), [33.34, 33.33, 33.33]);
});

test("11: R$ 0,02 em 3 parcelas é recusado antes de gravar (não cria parcela zero)", () => {
  assert.throws(() => dividirEmParcelas(0.02, 3), /não dá para dividir/);
  assert.deepEqual(dividirEmParcelas(0.02, 2), [0.01, 0.01]);
});

test("parcelas sempre somam o total em centavos e nenhuma é zero", () => {
  for (const total of [0.03, 1, 9.99, 100, 1234.56, 99999.99]) {
    for (const n of [1, 2, 3, 7, 12, 60]) {
      if (n > centavos(total)) continue;
      const p = dividirEmParcelas(total, n);
      assert.equal(p.reduce((s, v) => s + centavos(v), 0), centavos(total));
      assert.ok(p.every((v) => v > 0));
    }
  }
});

test("10: 0,10 + 0,70 contra 0,80 dá saldo zero em centavos", () => {
  assert.notEqual(0.8 - (0.1 + 0.7), 0); // o problema do ponto flutuante
  assert.equal(centavos(0.8) - (centavos(0.1) + centavos(0.7)), 0);
});

test("31/01/2028 + 1 mês = 29/02/2028", () => {
  assert.equal(somarMeses("2028-01-31", 1), "2028-02-29");
});
