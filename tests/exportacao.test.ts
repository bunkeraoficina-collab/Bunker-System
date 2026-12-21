// Item 22/23 da auditoria: a exportação não pode perder linha sem avisar, tem que levar o
// cabeçalho mesmo em tabela vazia e um manifesto com versão e contagens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarExportacao, tabelaCSV, type RetratoBanco } from "@/lib/exportacao";
import { criarZip, lerZip } from "@/lib/zip";

function retrato(clientes: number): RetratoBanco {
  const linhas = Array.from({ length: clientes }, (_, i) => ({ id: `c${i}`, nome: `Cliente ${i}` }));
  return {
    versao_formato: 2,
    versao_banco: "20261221000100",
    gerado_em: "2026-12-21T12:00:00Z",
    tabelas: {
      clientes: { colunas: ["id", "nome"], total: clientes },
      agendamentos: { colunas: ["id", "inicio", "cliente_id"], total: 0 },
    },
    somas: { os_total_liquido: 0 },
    linhas: { clientes: linhas, agendamentos: [] },
  };
}

test("100.001 clientes saem todos, com IDs distintos, e o ZIP lê de volta", async () => {
  const { arquivos, manifesto } = montarExportacao(retrato(100_001));
  assert.equal(manifesto.tabelas.clientes.linhas, 100_001);
  const zip = await lerZip(criarZip(arquivos), 500_000_000);
  const csv = new TextDecoder().decode(zip.get("clientes.csv")!).replace(/^\uFEFF/, "");
  const linhas = csv.split("\r\n");
  assert.equal(linhas[0], "id;nome");
  const ids = new Set(linhas.slice(1).map((l) => l.split(";")[0]));
  assert.equal(ids.size, 100_001);
  const m = JSON.parse(new TextDecoder().decode(zip.get("manifesto.json")!));
  assert.equal(m.versao_formato, 2);
  assert.equal(m.tabelas.clientes.linhas, 100_001);
});

test("tabela vazia sai com cabeçalho", () => {
  const { arquivos } = montarExportacao(retrato(0));
  const ag = arquivos.find((a) => a.nome === "agendamentos.csv")!;
  assert.equal(ag.conteudo, "\uFEFFid;inicio;cliente_id");
  assert.equal(tabelaCSV(["a", "b"], []), "\uFEFFa;b");
});

test("contagem diferente do banco = erro, nada de ZIP incompleto", () => {
  const r = retrato(10);
  r.tabelas.clientes.total = 11;
  assert.throws(() => montarExportacao(r), /contou 11 e vieram 10/);
});

test("ID repetido = erro", () => {
  const r = retrato(3);
  r.linhas.clientes[2].id = "c0";
  assert.throws(() => montarExportacao(r), /IDs repetidos/);
});

test("célula com fórmula e separador fica segura", () => {
  const csv = tabelaCSV(["x"], [{ x: "=1+1" }, { x: "a;b" }, { x: -5 }]);
  assert.deepEqual(csv.split("\r\n").slice(1), ["'=1+1", '"a;b"', "-5"]);
});
