import { test } from "node:test";
import assert from "node:assert/strict";
import { decodificar, lerCSV, lerData, lerExtrato, lerOFX, lerValor } from "../src/lib/extrato.ts";

test("valores no formato brasileiro e outros", () => {
  assert.equal(lerValor("1.234,56"), 1234.56);
  assert.equal(lerValor("-1.234,56"), -1234.56);
  assert.equal(lerValor("1234.56"), 1234.56);
  assert.equal(lerValor("R$ -50,00"), -50);
  assert.equal(lerValor("(50,00)"), -50);
  assert.equal(lerValor("50,00 D"), -50);
  assert.equal(lerValor("50,00 C"), 50);
  assert.equal(lerValor("0,10"), 0.1);
  assert.equal(lerValor("abc"), null);
  assert.equal(lerValor(""), null);
});

test("datas", () => {
  assert.equal(lerData("31/12/2026"), "2026-12-31");
  assert.equal(lerData("05/01/27"), "2027-01-05");
  assert.equal(lerData("2026-12-31"), "2026-12-31");
  assert.equal(lerData("20261231120000[-3:BRT]"), "2026-12-31");
  assert.equal(lerData("31/02/2026"), null);
});

const OFX = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<DTSTART>20261201
<DTEND>20261221
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261218100000[-3:BRT]<TRNAMT>150.00<FITID>A1<MEMO>PIX RECEBIDO JOAO
</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261219<TRNAMT>-12.90<FITID>A2<NAME>TARIFA<MEMO>TARIFA PACOTE
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261220<TRNAMT>97,00<FITID>A3<MEMO>STONE REPASSE
</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1234.10<DTASOF>20261221</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

test("OFX: linhas, FITID como chave, período e saldo", () => {
  const e = lerOFX(OFX);
  assert.equal(e.linhas.length, 3);
  assert.deepEqual(e.linhas[0], { data: "2026-12-18", valor: 150, descricao: "PIX RECEBIDO JOAO", documento: null, chave: "fitid:A1" });
  assert.equal(e.linhas[1].valor, -12.9);
  assert.equal(e.linhas[1].descricao, "TARIFA · TARIFA PACOTE");
  assert.equal(e.linhas[2].valor, 97);
  assert.equal(e.inicio, "2026-12-01");
  assert.equal(e.fim, "2026-12-21");
  assert.equal(e.saldoFinal, 1234.1);
  assert.equal(lerExtrato("x.txt", OFX).formato, "ofx");
});

test("OFX com FITID repetido usa o conteúdo (não perde linha)", () => {
  const t = `<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>10<FITID>0<MEMO>A</STMTTRN><STMTTRN><DTPOSTED>20261201<TRNAMT>10<FITID>0<MEMO>A</STMTTRN></OFX>`;
  const e = lerOFX(t);
  assert.equal(e.linhas.length, 2);
  assert.notEqual(e.linhas[0].chave, e.linhas[1].chave);
});

test("CSV com ; e valor único, pula saldo do dia e cabeçalho depois de linhas soltas", () => {
  const csv = `Extrato conta corrente
Agência 0001 Conta 12345
Data Lançamento;Descrição;Valor;Saldo
18/12/2026;PIX RECEBIDO MARIA;"1.200,00";5.000,00
18/12/2026;SALDO DO DIA;;5.000,00
19/12/2026;PAGTO BOLETO FORNECEDOR;-350,50;4.649,50
19/12/2026;PAGTO BOLETO FORNECEDOR;-350,50;4.299,00`;
  const e = lerCSV(csv);
  assert.equal(e.linhas.length, 3);
  assert.equal(e.ignoradas, 1);
  assert.equal(e.linhas[0].valor, 1200);
  assert.equal(e.linhas[1].valor, -350.5);
  // Duas linhas idênticas no mesmo dia: chaves diferentes; o mesmo arquivo dá as mesmas chaves.
  assert.notEqual(e.linhas[1].chave, e.linhas[2].chave);
  assert.deepEqual(lerCSV(csv).linhas.map((l) => l.chave), e.linhas.map((l) => l.chave));
  assert.equal(e.inicio, "2026-12-18");
  assert.equal(e.fim, "2026-12-19");
});

test("CSV com vírgula, identificador e colunas de crédito/débito", () => {
  const nubank = `Data,Valor,Identificador,Descrição
01/12/2026,250.00,abc-1,Transferência recebida pelo Pix - JOSE
02/12/2026,-80.00,abc-2,Compra no débito`;
  const e = lerCSV(nubank);
  assert.deepEqual(e.linhas.map((l) => [l.valor, l.chave]), [[250, "id:abc-1"], [-80, "id:abc-2"]]);

  const cd = `data;historico;credito;debito
03/12/2026;DEP;100,00;
04/12/2026;TAR;;5,00`;
  assert.deepEqual(lerCSV(cd).linhas.map((l) => l.valor), [100, -5]);
});

test("CSV sem cabeçalho reconhecível dá erro claro", () => {
  assert.throws(() => lerCSV("a;b\n1;2"), /cabeçalho/);
});

test("arquivo em Windows-1252 é lido sem caracteres quebrados", () => {
  const bytes = new Uint8Array([0x44, 0x45, 0x50, 0xd3, 0x53, 0x49, 0x54, 0x4f]); // "DEPÓSITO" em 1252
  assert.equal(decodificar(bytes), "DEPÓSITO");
});
