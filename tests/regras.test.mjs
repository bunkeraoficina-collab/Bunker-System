// Testes das regras puras. Rodar: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { choquesDeAgenda, cicloDaOS, clienteAvisado, estadoAviso, mensagemCompraNaoCancelada } from "../src/lib/regras.ts";

const c1 = "2026-12-21T10:00:00.123456+00:00";
const c2 = "2026-12-21T15:30:00+00:00";

test("19: abrir o WhatsApp não conta como aviso feito", () => {
  const e = estadoAviso([{ situacao: "aberto", ciclo: c1 }], c1);
  assert.equal(e, "aberto");
  assert.equal(clienteAvisado(e), false);
});

test("19: confirmação manual e aceite da API contam como avisado", () => {
  assert.equal(estadoAviso([{ situacao: "aberto", ciclo: c1 }, { situacao: "confirmado", ciclo: c1 }], c1), "confirmado");
  assert.equal(clienteAvisado(estadoAviso([{ situacao: "enviado", ciclo: c1 }], c1)), true);
});

test("19: erro não conta; reserva ou resultado incerto fica pendente visível", () => {
  assert.equal(estadoAviso([{ situacao: "erro", ciclo: c1 }], c1), "pendente");
  assert.equal(estadoAviso([{ situacao: "incerto", ciclo: c1 }], c1), "incerto");
  assert.equal(estadoAviso([{ situacao: "reservado", ciclo: c1 }], c1), "incerto");
});

test("21: aviso de um ciclo antigo não vale para a nova retirada", () => {
  assert.equal(estadoAviso([{ situacao: "confirmado", ciclo: c1 }], c2), "pendente");
  // Mesmo instante escrito de outro jeito (o banco devolve com fuso) continua sendo o mesmo ciclo.
  assert.equal(estadoAviso([{ situacao: "confirmado", ciclo: "2026-12-21T07:00:00.123-03:00" }], c1), "confirmado");
});

test("21: ciclo usa pronta_em e cai na abertura para OS antigas", () => {
  assert.equal(cicloDaOS({ pronta_em: c2, aberta_em: c1 }), c2);
  assert.equal(cicloDaOS({ pronta_em: null, aberta_em: c1 }), c1);
});

const ag = (id, hora, dur, situacao = "marcado") => ({ id, inicio: `2026-12-22T${hora}:00-03:00`, duracao_min: dur, nome: id, situacao });

test("17: 9h-10h e 9h30-10h30 do mesmo mecânico se chocam", () => {
  const r = choquesDeAgenda({ inicio: "2026-12-22T09:30:00-03:00", duracao_min: 60 }, [ag("a", "09:00", 60)]);
  assert.deepEqual(r.map((x) => x.id), ["a"]);
});

test("17: serviço às 10h depois de um que termina às 10h é permitido", () => {
  assert.equal(choquesDeAgenda({ inicio: "2026-12-22T10:00:00-03:00", duracao_min: 60 }, [ag("a", "09:00", 60)]).length, 0);
});

test("17: cancelado, falta e o próprio agendamento (edição) não contam", () => {
  const lista = [ag("a", "09:00", 60, "cancelado"), ag("b", "09:00", 60, "faltou"), ag("c", "09:00", 60)];
  assert.equal(choquesDeAgenda({ id: "c", inicio: "2026-12-22T09:00:00-03:00", duracao_min: 30 }, lista).length, 0);
});

test("16: cancelar compra já recebida avisa o conflito", () => {
  assert.match(mensagemCompraNaoCancelada("recebida"), /já foi recebida/);
  assert.match(mensagemCompraNaoCancelada("cancelada"), /já estava cancelada/);
  assert.match(mensagemCompraNaoCancelada(null), /não foi encontrada/);
});
