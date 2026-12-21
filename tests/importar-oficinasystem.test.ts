// Pedido da frente B (saldo da OS = valor − juros + desconto): no recebimento ligado a uma
// OS, o desconto do OficinaSystem já está no total da OS e não pode ir de novo para o
// lançamento (a OS ficaria com crédito do cliente). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { converterBackup } from "@/lib/importar-oficinasystem";

const csv = (cab: string, linhas: Record<string, string>[]) => {
  const cols = cab.split(";");
  return [cab, ...linhas.map((l) => cols.map((c) => l[c] ?? "").join(";"))].join("\n");
};

const CAB = {
  clientes: "id_interno;pessoa;documento;razao;fantasia;nome;telefones;emails;data_nascimento;cep;estado;cidade;bairro;endereco;numero;complemento;observacoes;ativo;deletado;data_cadastro",
  veiculos: "id_interno;id_cliente;placa;marca;modelo;cor;chassi;ano;cilindradas;km_atual;observacoes;ativo;deletado;data_cadastro",
  os: "id_interno;id_cliente;cliente;id_veiculo;placa;marca;modelo;situacao;data_abertura;data_saida;finalizado;valor_bruto_total;valor_desconto_total;valor_liquido_total;km_atual;km_saida;defeitos_apresentados;laudo_tecnico;observacao_interna;observacao_externa;deletado;criado;atualizado",
  os_itens: "id_interno;id_os;nome;codigo;marca;quantidade;valor_unit;desconto;total_bruto;total_liquido;terceirizado;aprovado;status;data_registro",
  contas: "id_interno;cliente;fornecedor;pagante_outro;plano_de_contas;valor;valor_restante;valor_juros;valor_desconto;data_vencimento;cancelado;observacoes;data_cadastro",
  pagamentos: "id_interno;tipo;id_conta;forma_pagamento;maquina;valor;valor_juros;valor_desconto;taxa;parcelas;cancelado;data_previsao;data_pagamento;data_recebimento;data_cadastro",
};

function arquivos(contaValor: string, contaDesconto: string) {
  return new Map<string, string>([
    ["clientes.csv", csv(CAB.clientes, [{ id_interno: "1", pessoa: "F", nome: "Cliente Teste", ativo: "1", deletado: "0" }])],
    ["veiculos.csv", csv(CAB.veiculos, [{ id_interno: "1", id_cliente: "1", placa: "ABC1D23", marca: "HONDA", modelo: "CG", ativo: "1", deletado: "0" }])],
    ["os.csv", csv(CAB.os, [{
      id_interno: "10", id_cliente: "1", cliente: "Cliente Teste", id_veiculo: "1", placa: "ABC1D23", situacao: "Finalizada",
      data_abertura: "2026-01-10 10:00:00", finalizado: "2026-01-11 10:00:00",
      valor_bruto_total: "100.00", valor_desconto_total: "10.00", valor_liquido_total: "90.00", deletado: "0",
    }])],
    ["os_itens.csv", csv(CAB.os_itens, [{
      id_interno: "1", id_os: "10", nome: "Troca de óleo", quantidade: "1", valor_unit: "100.00", desconto: "10.00",
      total_bruto: "100.00", total_liquido: "90.00", terceirizado: "0", aprovado: "1", status: "1",
    }])],
    ["contas_receber.csv", csv(CAB.contas, [{
      id_interno: "5", cliente: "Cliente Teste", plano_de_contas: "Venda de OS", valor: contaValor, valor_restante: "0.00",
      valor_desconto: contaDesconto, data_vencimento: "2026-01-11", cancelado: "0",
    }])],
    ["contas_pagar.csv", csv(CAB.contas, [])],
    ["contas_pagamentos.csv", csv(CAB.pagamentos, [{
      id_interno: "1", tipo: "Receber", id_conta: "5", forma_pagamento: "Dinheiro", valor: "90.00",
      valor_desconto: "0.00", cancelado: "0", data_pagamento: "2026-01-11",
    }])],
  ]);
}

test("desconto da OS não se repete no recebimento ligado a ela", () => {
  const r = converterBackup(arquivos("100.00", "10.00"));
  assert.equal(r.dados.lancamentos.length, 1);
  const l = r.dados.lancamentos[0];
  assert.equal(l.os_ext, "10");
  assert.equal(l.valor, 90);
  assert.equal(l.desconto, 0);
  assert.match(String(l.observacoes), /^Importado do OficinaSystem \(pagamento 1 da conta a receber 5\); desconto de R\$ 10\.00 já no total da OS$/);
});

test("conta sem OS mantém o desconto", () => {
  const a = arquivos("100.00", "10.00");
  a.set("contas_receber.csv", a.get("contas_receber.csv")!.replace("Venda de OS", "Outras receitas"));
  const l = converterBackup(a).dados.lancamentos[0];
  assert.equal(l.os_ext, null);
  assert.equal(l.desconto, 10);
});
