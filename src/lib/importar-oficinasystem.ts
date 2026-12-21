/**
 * Importação no formato do backup do OficinaSystem: um ZIP com um CSV por tipo
 * (separador ";", primeira linha com os nomes das colunas). Converte cada arquivo para o
 * formato do Bunker. Funções puras, rodam no navegador; quem grava é a função
 * importar_dados() do banco.
 */
import { comporEndereco } from "@/lib/cep";
import { mascararDocumento, soDigitos } from "@/lib/documento";
import { lerCSV } from "@/lib/importacao";

type Linha = Record<string, string>;

/** Arquivos esperados e as colunas que o sistema usa de cada um. */
export const FORMATO: Record<string, { rotulo: string; colunas: string[]; opcional?: boolean }> = {
  "clientes.csv": {
    rotulo: "Clientes",
    colunas: ["id_interno", "pessoa", "documento", "razao", "fantasia", "nome", "telefones", "emails", "data_nascimento", "cep", "estado", "cidade", "bairro", "endereco", "numero", "complemento", "observacoes", "ativo", "deletado"],
  },
  "veiculos.csv": {
    rotulo: "Motos",
    colunas: ["id_interno", "id_cliente", "placa", "marca", "modelo", "cor", "chassi", "ano", "cilindradas", "km_atual", "observacoes", "deletado"],
  },
  "fornecedores.csv": {
    rotulo: "Fornecedores",
    colunas: ["id_interno", "razao", "fantasia", "nome", "documento", "vendedor", "telefones", "emails", "observacoes", "ativo", "deletado"],
  },
  "produtos.csv": {
    rotulo: "Peças",
    colunas: ["id_interno", "nome", "codigo_fabricante", "codigo_similares", "valor_venda", "valor_balcao", "valor_custo", "estoque", "estoque_minimo", "localizacao", "aplicacao_livre", "ativo", "deletado", "fabricante"],
  },
  "servicos.csv": {
    rotulo: "Serviços",
    colunas: ["id_interno", "nome", "terceirizado", "veiculo", "valor_venda", "vida_util_mes", "vida_util_km", "ativo", "deletado", "tempo_execucao"],
  },
  "os.csv": {
    rotulo: "Ordens de serviço",
    colunas: ["id_interno", "id_cliente", "cliente", "id_veiculo", "placa", "situacao", "data_abertura", "data_saida", "finalizado", "valor_bruto_total", "valor_desconto_total", "valor_liquido_total", "km_atual", "km_saida", "defeitos_apresentados", "laudo_tecnico", "servicos_a_executar", "observacao_interna", "observacao_externa", "deletado", "criado"],
  },
  "os_itens.csv": {
    rotulo: "Itens das OS",
    colunas: ["id_os", "nome", "quantidade", "valor_unit", "terceirizado", "aprovado", "status"],
  },
  "maquinas.csv": { rotulo: "Máquinas de cartão", colunas: ["id_interno", "nome", "ativo", "deletado"] },
  "contas_receber.csv": {
    rotulo: "Contas a receber",
    colunas: ["id_interno", "cliente", "fornecedor", "plano_de_contas", "valor", "valor_restante", "valor_desconto", "data_vencimento", "cancelado"],
  },
  "contas_pagar.csv": {
    rotulo: "Contas a pagar",
    colunas: ["id_interno", "cliente", "fornecedor", "plano_de_contas", "valor", "valor_restante", "valor_desconto", "data_vencimento", "cancelado"],
  },
  "contas_pagamentos.csv": {
    rotulo: "Pagamentos das contas",
    colunas: ["id_interno", "tipo", "id_conta", "forma_pagamento", "maquina", "valor", "valor_juros", "taxa", "parcelas", "cancelado", "data_previsao", "data_pagamento"],
  },
  "bandeiras.csv": { rotulo: "Bandeiras de cartão", colunas: [], opcional: true },
  "pdv.csv": { rotulo: "Vendas no balcão (PDV)", colunas: [], opcional: true },
  "pdv_itens.csv": { rotulo: "Itens do PDV", colunas: [], opcional: true },
};

export type ItemImportado = {
  tipo: "peca" | "servico";
  produto_ext: string | null;
  servico_ext: string | null;
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  situacao: "aprovado" | "recusado";
};

export type DadosImportacao = {
  clientes: Record<string, unknown>[];
  motos: Record<string, unknown>[];
  fornecedores: Record<string, unknown>[];
  produtos: Record<string, unknown>[];
  servicos: Record<string, unknown>[];
  maquinas: Record<string, unknown>[];
  os: (Record<string, unknown> & { itens: ItemImportado[] })[];
  lancamentos: Record<string, unknown>[];
};

export type TipoImportado = keyof DadosImportacao | "itens_os";

export const ROTULOS: Record<TipoImportado, string> = {
  clientes: "Clientes",
  motos: "Motos",
  fornecedores: "Fornecedores",
  produtos: "Peças",
  servicos: "Serviços",
  maquinas: "Máquinas de cartão",
  os: "Ordens de serviço",
  itens_os: "Itens das OS",
  lancamentos: "Lançamentos (contas e pagamentos)",
};

export type ErroImportacao = { arquivo: string; linha: number; erro: string };

export type ResultadoConversao = {
  dados: DadosImportacao;
  /** Linhas aproveitadas por tipo. */
  lidos: Record<TipoImportado, number>;
  /** Linhas que não entram (com o motivo). */
  erros: ErroImportacao[];
  /** Ajustes feitos e partes que ficam de fora, para mostrar na prévia. */
  avisos: string[];
};

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

/** Texto do arquivo: UTF-8; se não for, Latin-1 (Windows). Sem o BOM. */
export function textoDoArquivo(bytes: Uint8Array): string {
  let t: string;
  try {
    t = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    t = new TextDecoder("latin1").decode(bytes);
  }
  return t.replace(/^\uFEFF/, "");
}

function tabela(texto: string): { colunas: string[]; linhas: Linha[] } {
  const brutas = lerCSV(texto).filter((l) => l.some((c) => c.trim() !== ""));
  if (brutas.length === 0) return { colunas: [], linhas: [] };
  const colunas = brutas[0].map((c) => c.trim().toLowerCase());
  if (colunas.length === 1 && colunas[0] === "sem_registros") return { colunas: [], linhas: [] };
  const linhas = brutas.slice(1).map((l) => Object.fromEntries(colunas.map((c, i) => [c, (l[i] ?? "").trim()])));
  return { colunas, linhas };
}

/** Confere se o ZIP tem os arquivos e as colunas do formato. Devolve a lista de problemas. */
export function conferirFormato(arquivos: Map<string, string>): string[] {
  const problemas: string[] = [];
  for (const [nome, f] of Object.entries(FORMATO)) {
    const texto = arquivos.get(nome);
    if (texto === undefined) {
      if (!f.opcional) problemas.push(`Falta o arquivo ${nome} (${f.rotulo}).`);
      continue;
    }
    const { colunas } = tabela(texto);
    if (colunas.length === 0) continue; // arquivo vazio ("sem_registros")
    const faltam = f.colunas.filter((c) => !colunas.includes(c));
    if (faltam.length) problemas.push(`${nome}: faltam as colunas ${faltam.join(", ")}.`);
  }
  return problemas;
}

// ---------------------------------------------------------------------------
// Conversões de campo
// ---------------------------------------------------------------------------

const txt = (v: string | undefined) => (v ?? "").trim() || null;
const chave = (v: string | null | undefined) =>
  (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
const num = (v: string | undefined): number | null => {
  const s = (v ?? "").trim();
  if (!s) return null;
  // O OficinaSystem grava 1234.56; aceita também 1.234,56.
  const n = Number(/,\d{1,3}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) ? n : null;
};
const inteiro = (v: string | undefined, min = 0): number | null => {
  const n = num(v);
  return n === null || n < min ? null : Math.round(n);
};
const dinheiro = (v: string | undefined) => Math.max(0, Math.round((num(v) ?? 0) * 100) / 100);
const dataISO = (v: string | undefined): string | null => {
  const m = (v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m || m[1] === "0000" || m[2] === "00" || m[3] === "00") return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
};
/** "2025-11-11 16:55:00" (hora de Brasília) → ISO com fuso. */
const dataHora = (v: string | undefined): string | null => {
  const d = dataISO(v);
  if (!d) return null;
  const h = (v ?? "").match(/[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  return `${d}T${h ? `${h[1]}:${h[2]}:${h[3] ?? "00"}` : "12:00:00"}-03:00`;
};
const lista = (v: string | undefined): string[] => {
  const s = (v ?? "").trim();
  if (!s) return [];
  try {
    const j = JSON.parse(s);
    if (Array.isArray(j)) return j.map((x) => String(x ?? "").trim()).filter(Boolean);
  } catch {
    /* texto comum */
  }
  return s.split(/[,;/]/).map((x) => x.trim()).filter(Boolean);
};
const documento = (v: string | undefined): string | null => {
  const d = soDigitos(v ?? "");
  if (d.length === 11 || d.length === 14) return mascararDocumento(d);
  return txt(v);
};
const linhas = (...partes: (string | null | false | undefined)[]) => partes.filter(Boolean).join("\n") || null;
const sim = (v: string | undefined) => (v ?? "").trim() === "1";
const placaLimpa = (v: string | undefined) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

const SITUACOES: Record<string, string> = {
  orcamento: "orcamento",
  aberta: "orcamento",
  aberto: "orcamento",
  "aguardando aprovacao": "aguardando_aprovacao",
  aprovado: "aprovada",
  aprovada: "aprovada",
  "em execucao": "em_execucao",
  "em andamento": "em_execucao",
  "aguardando peca": "aguardando_peca",
  "aguardando pecas": "aguardando_peca",
  pronta: "pronta",
  pronto: "pronta",
  // No OficinaSystem, "Finalizada" e "Paga" já saíram da oficina.
  finalizada: "entregue",
  finalizado: "entregue",
  paga: "entregue",
  pago: "entregue",
  entregue: "entregue",
  cancelada: "cancelada",
  cancelado: "cancelada",
};

function forma(v: string | undefined): string {
  const k = chave(v);
  if (k.includes("pix")) return "pix";
  if (k.includes("dinheiro")) return "dinheiro";
  if (k.includes("debito")) return "debito";
  if (k.includes("credito") || k.includes("cartao")) return "credito";
  if (k.includes("boleto")) return "boleto";
  if (k.includes("transf") || k.includes("ted") || k.includes("doc")) return "transferencia";
  return "outro";
}

// ---------------------------------------------------------------------------
// Conversão
// ---------------------------------------------------------------------------

export function converterBackup(arquivos: Map<string, string>): ResultadoConversao {
  const ler = (nome: string) => tabela(arquivos.get(nome) ?? "").linhas;
  const erros: ErroImportacao[] = [];
  const avisos: string[] = [];
  const erro = (arquivo: string, i: number, msg: string) => erros.push({ arquivo, linha: i + 2, erro: msg });
  const dados: DadosImportacao = { clientes: [], motos: [], fornecedores: [], produtos: [], servicos: [], maquinas: [], os: [], lancamentos: [] };
  let apagados = 0;

  // Clientes ---------------------------------------------------------------
  const clientePorExt = new Map<string, { nome: string }>();
  const clientePorNome = new Map<string, string>();
  ler("clientes.csv").forEach((c, i) => {
    if (sim(c.deletado)) return void apagados++;
    const pj = c.pessoa === "0";
    const nome = pj ? txt(c.razao) ?? txt(c.fantasia) ?? txt(c.nome) : txt(c.nome) ?? txt(c.razao) ?? txt(c.fantasia);
    if (!c.id_interno) return erro("clientes.csv", i, "Sem id_interno.");
    if (!nome) return erro("clientes.csv", i, "Cliente sem nome.");
    if (clientePorExt.has(c.id_interno)) return erro("clientes.csv", i, `id_interno ${c.id_interno} repetido.`);
    const tels = lista(c.telefones);
    const uf = (c.estado ?? "").toUpperCase();
    const temEndereco = c.endereco || c.cidade || c.cep;
    dados.clientes.push({
      ext: c.id_interno,
      nome,
      cpf_cnpj: documento(c.documento),
      telefone: tels[0] ?? null,
      email: lista(c.emails)[0] ?? null,
      endereco: temEndereco
        ? comporEndereco({ rua: c.endereco ?? "", numero: c.numero, complemento: c.complemento, bairro: c.bairro ?? "", cidade: c.cidade ?? "", uf, cep: soDigitos(c.cep ?? "").replace(/^(\d{5})(\d{3})$/, "$1-$2") })
        : null,
      observacoes: linhas(
        txt(c.observacoes),
        pj && txt(c.fantasia) && `Nome fantasia: ${c.fantasia}`,
        txt(c.apelido) && `Apelido: ${c.apelido}`,
        txt(c.rg) && `RG: ${c.rg}`,
        txt(c.responsavel) && `Responsável: ${c.responsavel}`,
        tels.length > 1 && `Outros telefones: ${tels.slice(1).join(", ")}`,
        txt(c.referencia) && `Referência: ${c.referencia}`,
      ),
      data_nascimento: dataISO(c.data_nascimento),
      ativo: c.ativo === undefined || c.ativo === "" ? true : sim(c.ativo),
      criado_em: dataHora(c.data_cadastro),
    });
    clientePorExt.set(c.id_interno, { nome });
    if (!clientePorNome.has(chave(nome))) clientePorNome.set(chave(nome), c.id_interno);
  });

  // Motos --------------------------------------------------------------------
  const motoPorExt = new Map<string, { cliente: string; placa: string }>();
  const motoPorPlaca = new Map<string, string>();
  const apelidoMoto = new Map<string, string>(); // moto repetida (mesma placa) → a primeira
  let semPlaca = 0;
  ler("veiculos.csv").forEach((v, i) => {
    if (sim(v.deletado)) return void apagados++;
    if (!v.id_interno) return erro("veiculos.csv", i, "Sem id_interno.");
    if (!clientePorExt.has(v.id_cliente)) return erro("veiculos.csv", i, `Moto ${v.placa || v.modelo}: o cliente ${v.id_cliente} não está em clientes.csv.`);
    let placa = placaLimpa(v.placa);
    if (!placa) {
      placa = `SEMPLACA${v.id_interno}`;
      semPlaca++;
    }
    const igual = motoPorPlaca.get(placa);
    if (igual) {
      apelidoMoto.set(v.id_interno, igual);
      avisos.push(`A placa ${placa} aparece mais de uma vez em veiculos.csv; ficou só a primeira (as OS das outras vão para ela).`);
      return;
    }
    const anos = (v.ano ?? "").match(/\d{4}/g) ?? [];
    const ano = anos.length ? Number(anos[anos.length - 1]) : null;
    dados.motos.push({
      ext: v.id_interno,
      cliente_ext: v.id_cliente,
      placa,
      marca: txt(v.marca),
      modelo: txt(v.modelo) ?? "Não informado",
      ano: ano && ano >= 1950 && ano <= 2100 ? ano : null,
      cor: txt(v.cor),
      cilindrada: inteiro(v.cilindradas, 1),
      chassi: txt(v.chassi),
      km_atual: inteiro(v.km_atual),
      observacoes: linhas(
        txt(v.observacoes),
        txt(v.renavam) && `Renavam: ${v.renavam}`,
        txt(v.numero_motor) && `Nº do motor: ${v.numero_motor}`,
        txt(v.combustivel) && `Combustível: ${v.combustivel}`,
        txt(v.motor) && !/não especificado/i.test(v.motor) && `Motor: ${v.motor}`,
        placa.startsWith("SEMPLACA") && "Moto sem placa no sistema antigo.",
      ),
      criado_em: dataHora(v.data_cadastro),
    });
    motoPorExt.set(v.id_interno, { cliente: v.id_cliente, placa });
    motoPorPlaca.set(placa, v.id_interno);
  });
  if (semPlaca) avisos.push(`${semPlaca} moto(s) sem placa entram como SEMPLACA + número (dá para corrigir depois no cadastro da moto).`);

  // Fornecedores -----------------------------------------------------------
  const fornecedorPorNome = new Map<string, string>();
  ler("fornecedores.csv").forEach((f, i) => {
    if (sim(f.deletado)) return void apagados++;
    const nome = txt(f.razao) ?? txt(f.fantasia) ?? txt(f.nome);
    if (!f.id_interno) return erro("fornecedores.csv", i, "Sem id_interno.");
    if (!nome) return erro("fornecedores.csv", i, "Fornecedor sem nome.");
    const temEndereco = f.endereco || f.cidade || f.cep;
    dados.fornecedores.push({
      ext: f.id_interno,
      nome,
      cnpj: documento(f.documento),
      telefone: lista(f.telefones)[0] ?? null,
      email: lista(f.emails)[0] ?? null,
      contato: txt(f.vendedor),
      observacoes: linhas(
        txt(f.observacoes),
        txt(f.fantasia) && f.fantasia !== nome && `Nome fantasia: ${f.fantasia}`,
        temEndereco && `Endereço: ${comporEndereco({ rua: f.endereco ?? "", numero: f.numero, complemento: f.complemento, bairro: f.bairro ?? "", cidade: f.cidade ?? "", uf: (f.estado ?? "").toUpperCase(), cep: soDigitos(f.cep ?? "") })}`,
        txt(f.insc_estadual) && `IE: ${f.insc_estadual}`,
        txt(f.site) && `Site: ${f.site}`,
        (num(f.desconto) ?? 0) > 0 && `Desconto: ${f.desconto}%`,
      ),
      ativo: f.ativo === undefined || f.ativo === "" ? true : sim(f.ativo),
      criado_em: dataHora(f.data_cadastro),
    });
    for (const n of [f.razao, f.fantasia, f.nome]) if (txt(n) && !fornecedorPorNome.has(chave(n))) fornecedorPorNome.set(chave(n), f.id_interno);
  });

  // Peças ------------------------------------------------------------------
  const produtoPorNome = new Map<string, string>();
  const codigos = new Set<string>();
  ler("produtos.csv").forEach((p, i) => {
    if (sim(p.deletado)) return void apagados++;
    const descricao = txt(p.nome);
    if (!p.id_interno) return erro("produtos.csv", i, "Sem id_interno.");
    if (!descricao) return erro("produtos.csv", i, "Peça sem nome.");
    let codigo = txt(p.codigo_fabricante) ?? txt(p.codigo_interno) ?? txt(p.codigo_barras);
    let similares = txt(p.codigo_similares);
    if (codigo && codigos.has(codigo.toLowerCase())) {
      avisos.push(`O código ${codigo} aparece em mais de uma peça; na peça "${descricao}" ele foi para "códigos similares".`);
      similares = [similares, codigo].filter(Boolean).join(", ");
      codigo = null;
    }
    if (codigo) codigos.add(codigo.toLowerCase());
    const balcao = dinheiro(p.valor_balcao);
    dados.produtos.push({
      ext: p.id_interno,
      codigo,
      descricao,
      marca: txt(p.fabricante),
      custo: dinheiro(p.valor_custo),
      preco_venda: dinheiro(p.valor_venda),
      preco_balcao: balcao > 0 ? balcao : null,
      estoque_atual: num(p.estoque) ?? 0,
      estoque_minimo: Math.max(0, num(p.estoque_minimo) ?? 0),
      localizacao: txt(p.localizacao),
      codigos_similares: similares,
      aplicacao_motos: txt(p.aplicacao_livre),
      ativo: p.ativo === undefined || p.ativo === "" ? true : sim(p.ativo),
      criado_em: dataHora(p.data_cadastro),
    });
    if (!produtoPorNome.has(chave(descricao))) produtoPorNome.set(chave(descricao), p.id_interno);
  });

  // Serviços ---------------------------------------------------------------
  const servicoPorNome = new Map<string, string>();
  ler("servicos.csv").forEach((s, i) => {
    if (sim(s.deletado)) return void apagados++;
    const descricao = txt(s.nome);
    if (!s.id_interno) return erro("servicos.csv", i, "Sem id_interno.");
    if (!descricao) return erro("servicos.csv", i, "Serviço sem nome.");
    const t = (s.tempo_execucao ?? "").match(/^(\d+):(\d{2})/);
    const minutos = t ? Number(t[1]) * 60 + Number(t[2]) : 0;
    dados.servicos.push({
      ext: s.id_interno,
      descricao,
      preco: dinheiro(s.valor_venda),
      tempo_estimado_min: minutos > 0 ? minutos : null,
      terceiro: sim(s.terceirizado),
      vida_util_km: inteiro(s.vida_util_km, 1),
      vida_util_meses: inteiro(s.vida_util_mes, 1),
      modelo_moto: txt(s.veiculo),
      ativo: s.ativo === undefined || s.ativo === "" ? true : sim(s.ativo),
      criado_em: dataHora(s.data_cadastro),
    });
    if (!servicoPorNome.has(chave(descricao))) servicoPorNome.set(chave(descricao), s.id_interno);
  });

  // Máquinas de cartão -----------------------------------------------------
  const maquinaPorNome = new Map<string, string>();
  ler("maquinas.csv").forEach((m, i) => {
    if (sim(m.deletado)) return void apagados++;
    const nome = txt(m.nome);
    if (!m.id_interno || !nome) return erro("maquinas.csv", i, "Máquina sem nome.");
    dados.maquinas.push({ ext: m.id_interno, nome, ativo: m.ativo === undefined || m.ativo === "" ? true : sim(m.ativo), criado_em: dataHora(m.data_cadastro) });
    maquinaPorNome.set(chave(nome), m.id_interno);
  });

  // OS e itens -------------------------------------------------------------
  const itensPorOS = new Map<string, { l: Linha; i: number }[]>();
  ler("os_itens.csv").forEach((l, i) => {
    const lista = itensPorOS.get(l.id_os) ?? [];
    lista.push({ l, i });
    itensPorOS.set(l.id_os, lista);
  });

  const numeros = new Set<number>();
  const osPorCliente = new Map<string, { ext: string; numero: number; liquido: number; data: string }[]>();
  let itensLidos = 0;
  let itensForaDoTotal = 0;
  let totaisDiferentes = 0;
  const situacoesDesconhecidas = new Set<string>();
  ler("os.csv").forEach((o, i) => {
    if (sim(o.deletado)) return void apagados++;
    const numero = inteiro(o.id_interno, 1);
    if (!numero) return erro("os.csv", i, "OS sem número (id_interno).");
    if (numeros.has(numero)) return erro("os.csv", i, `OS ${numero} repetida.`);
    let motoExt = apelidoMoto.get(o.id_veiculo) ?? o.id_veiculo;
    if (!motoPorExt.has(motoExt)) motoExt = motoPorPlaca.get(placaLimpa(o.placa)) ?? "";
    const moto = motoPorExt.get(motoExt);
    if (!moto) return erro("os.csv", i, `OS ${numero}: a moto ${o.placa || o.id_veiculo} não está em veiculos.csv.`);

    const situacaoTexto = chave(o.situacao);
    const situacao = SITUACOES[situacaoTexto];
    if (!situacao) situacoesDesconhecidas.add(o.situacao || "(vazia)");

    const itens: ItemImportado[] = [];
    for (const { l, i: li } of itensPorOS.get(o.id_interno) ?? []) {
      if (l.status === "0") { itensForaDoTotal++; continue; } // item apagado no sistema antigo
      const quantidade = num(l.quantidade) ?? 0;
      if (quantidade <= 0) { erro("os_itens.csv", li, `OS ${numero}, "${l.nome}": quantidade zerada.`); continue; }
      const descricao = txt(l.nome) ?? "Item sem nome";
      const k = chave(descricao);
      const servicoExt = servicoPorNome.get(k) ?? null;
      const produtoExt = servicoExt ? null : produtoPorNome.get(k) ?? null;
      // Sem cadastro com o mesmo nome: no OficinaSystem, "terceirizado = 1" marca as peças.
      const tipo: "peca" | "servico" = servicoExt ? "servico" : produtoExt || l.terceirizado === "1" ? "peca" : "servico";
      itens.push({
        tipo,
        produto_ext: tipo === "peca" ? produtoExt : null,
        servico_ext: tipo === "servico" ? servicoExt : null,
        descricao,
        quantidade,
        valor_unitario: dinheiro(l.valor_unit),
        situacao: l.aprovado === "2" ? "recusado" : "aprovado",
      });
    }
    itensLidos += itens.length;
    const bruto = itens.filter((x) => x.situacao === "aprovado").reduce((s, x) => s + Math.round(x.quantidade * x.valor_unitario * 100) / 100, 0);
    if (Math.abs(bruto - (num(o.valor_bruto_total) ?? 0)) > 0.05) totaisDiferentes++;

    const clienteDaOS = o.id_cliente && o.id_cliente !== moto.cliente ? clientePorExt.get(o.id_cliente)?.nome ?? o.cliente : null;
    const aberta = dataHora(o.data_abertura) ?? dataHora(o.criado);
    dados.os.push({
      ext: o.id_interno,
      numero,
      moto_ext: motoExt,
      situacao: situacao ?? "orcamento",
      km_entrada: inteiro(o.km_atual),
      km_saida: inteiro(o.km_saida),
      defeito_relatado: txt(o.defeitos_apresentados),
      diagnostico: txt(o.laudo_tecnico),
      observacoes: linhas(txt(o.observacao_externa), txt(o.servicos_a_executar) && `Serviços a executar: ${o.servicos_a_executar}`),
      observacao_interna: linhas(
        txt(o.observacao_interna),
        txt(o.executor) && `Executor no sistema antigo: ${o.executor}`,
        clienteDaOS && `Cliente na OS do sistema antigo: ${clienteDaOS} (a moto foi passada para o dono atual).`,
        !situacao && `Situação no sistema antigo: ${o.situacao || "(vazia)"}`,
      ),
      aberta_em: aberta,
      finalizada_em: dataHora(o.data_saida) ?? dataHora(o.finalizado) ?? dataHora(o.atualizado),
      desconto: dinheiro(o.valor_desconto_total),
      itens,
    });
    numeros.add(numero);
    const cli = o.id_cliente || moto.cliente;
    const l = osPorCliente.get(cli) ?? [];
    l.push({ ext: o.id_interno, numero, liquido: num(o.valor_liquido_total) ?? 0, data: (o.finalizado || o.data_saida || o.data_abertura || "").slice(0, 10) });
    osPorCliente.set(cli, l);
  });
  const osExts = new Set(dados.os.map((o) => String(o.ext)));
  for (const [idOS, lista] of itensPorOS) {
    if (!osExts.has(idOS) && !lista.every(({ l }) => l.status === "0")) {
      for (const { i } of lista) erro("os_itens.csv", i, `O item é da OS ${idOS}, que não entrou.`);
    }
  }
  if (situacoesDesconhecidas.size) avisos.push(`Situações de OS que o sistema não conhece entraram como Orçamento: ${[...situacoesDesconhecidas].join(", ")}.`);
  if (itensForaDoTotal) avisos.push(`${itensForaDoTotal} item(ns) de OS apagados no sistema antigo ficam de fora.`);
  if (totaisDiferentes) avisos.push(`${totaisDiferentes} OS ficaram com total diferente do sistema antigo (diferença de arredondamento ou item sem status).`);

  // Financeiro: contas e pagamentos ---------------------------------------
  const receber = new Map(ler("contas_receber.csv").map((c, i) => [c.id_interno, { c, i }]));
  const pagar = new Map(ler("contas_pagar.csv").map((c, i) => [c.id_interno, { c, i }]));
  const osUsadas = new Set<string>();
  const osDaConta = new Map<string, string | null>();
  /** Liga a conta a receber de "Venda de OS" à OS do mesmo cliente com o mesmo valor. */
  const acharOS = (c: Linha): string | null => {
    if (osDaConta.has(c.id_interno)) return osDaConta.get(c.id_interno)!;
    const cli = clientePorNome.get(chave(c.cliente));
    const valores = [num(c.valor) ?? 0, (num(c.valor) ?? 0) - (num(c.valor_desconto) ?? 0)];
    const candidatas = (cli ? osPorCliente.get(cli) ?? [] : [])
      .filter((o) => !osUsadas.has(o.ext) && valores.some((v) => Math.abs(v - o.liquido) < 0.02))
      .sort((a, b) => Math.abs(Date.parse(a.data) - Date.parse(c.data_vencimento)) - Math.abs(Date.parse(b.data) - Date.parse(c.data_vencimento)));
    const achada = candidatas[0]?.ext ?? null;
    if (achada) osUsadas.add(achada);
    osDaConta.set(c.id_interno, achada);
    return achada;
  };
  const categoria = (entrada: boolean, plano: string) => {
    const k = chave(plano);
    if (entrada) return k === "venda de os" ? "Serviços (OS)" : /balcao|pdv|venda de produto/.test(k) ? "Venda de peças no balcão" : txt(plano) ?? "Outras entradas";
    return k === "fornecedor a pagar" ? "Compra de peças" : txt(plano) ?? "Outras saídas";
  };
  const base = (c: Linha, entrada: boolean) => {
    const osExt = entrada && chave(c.plano_de_contas) === "venda de os" ? acharOS(c) : null;
    const numeroOS = osExt ? dados.os.find((o) => o.ext === osExt)?.numero : null;
    const quem = txt(c.cliente) ?? txt(c.fornecedor) ?? txt(c.pagante_outro);
    return {
      tipo: entrada ? "entrada" : "saida",
      descricao: numeroOS ? `OS #${numeroOS}` : [txt(c.plano_de_contas) ?? (entrada ? "Recebimento" : "Pagamento"), quem].filter(Boolean).join(" - "),
      categoria: categoria(entrada, c.plano_de_contas),
      os_ext: osExt,
      cliente_ext: clientePorNome.get(chave(c.cliente)) ?? null,
      fornecedor_ext: fornecedorPorNome.get(chave(c.fornecedor)) ?? null,
    };
  };

  let semValor = 0;
  const descontoUsado = new Set<string>();
  ler("contas_pagamentos.csv").forEach((p, i) => {
    const entrada = chave(p.tipo).startsWith("receb");
    const conta = (entrada ? receber : pagar).get(p.id_conta)?.c;
    if (!conta) return erro("contas_pagamentos.csv", i, `Pagamento ${p.id_interno}: a conta ${p.id_conta} não está em contas_${entrada ? "receber" : "pagar"}.csv.`);
    if (sim(p.cancelado) || sim(conta.cancelado)) return;
    const valor = dinheiro(p.valor);
    if (valor <= 0) return void semValor++;
    const f = forma(p.forma_pagamento);
    const cartao = f === "credito" || f === "debito";
    const chaveConta = `${entrada ? "r" : "p"}${p.id_conta}`;
    const descontoConta = descontoUsado.has(chaveConta) ? 0 : dinheiro(conta.valor_desconto);
    descontoUsado.add(chaveConta);
    const pago = dataISO(p.data_pagamento) ?? dataISO(p.data_recebimento);
    const b = base(conta, entrada);
    // Recebimento ligado a uma OS: o desconto do sistema antigo já está no total da OS. No
    // lançamento, "desconto" é só o abatimento dado na hora de receber (abate a dívida da OS);
    // repetir o desconto da OS aqui faria a OS aparecer com crédito do cliente.
    const desconto = b.os_ext ? 0 : descontoConta;
    const notaDesconto = b.os_ext && descontoConta > 0 ? `; desconto de R$ ${descontoConta.toFixed(2)} já no total da OS` : "";
    dados.lancamentos.push({
      ...b,
      valor,
      forma: f,
      vencimento: dataISO(p.data_previsao) ?? pago ?? dataISO(conta.data_vencimento),
      pago_em: pago,
      parcelas: f === "credito" ? Math.min(Math.max(1, inteiro(p.parcelas) ?? 1), 24) : null,
      maquina_ext: cartao ? maquinaPorNome.get(chave(p.maquina)) ?? null : null,
      taxa_cartao: cartao ? Math.round(valor * (num(p.taxa) ?? 0)) / 100 : 0,
      juros: dinheiro(p.valor_juros),
      desconto,
      observacoes: `Importado do OficinaSystem (pagamento ${p.id_interno} da conta a ${entrada ? "receber" : "pagar"} ${p.id_conta})${notaDesconto}`,
      criado_em: dataHora(p.data_cadastro),
    });
  });

  // Saldo ainda em aberto vira conta a receber/pagar pendente.
  for (const [entrada, mapa] of [[true, receber], [false, pagar]] as const) {
    for (const { c, i } of mapa.values()) {
      if (sim(c.cancelado)) continue;
      const restante = dinheiro(c.valor_restante);
      if (restante <= 0) continue;
      const venc = dataISO(c.data_vencimento);
      if (!venc) { erro(entrada ? "contas_receber.csv" : "contas_pagar.csv", i, `Conta ${c.id_interno}: saldo em aberto sem data de vencimento.`); continue; }
      dados.lancamentos.push({
        ...base(c, entrada),
        valor: restante,
        forma: null,
        vencimento: venc,
        pago_em: null,
        parcelas: null,
        maquina_ext: null,
        taxa_cartao: 0,
        juros: 0,
        desconto: 0,
        observacoes: `Importado do OficinaSystem (saldo em aberto da conta a ${entrada ? "receber" : "pagar"} ${c.id_interno})`,
        criado_em: dataHora(c.data_cadastro),
      });
    }
  }
  if (semValor) avisos.push(`${semValor} pagamento(s) com valor zero ficam de fora.`);
  const contasSemNada = [...receber.values()].filter(({ c }) => !sim(c.cancelado) && (num(c.valor) ?? 0) > 0 && dinheiro(c.valor_restante) <= 0 && !ler("contas_pagamentos.csv").some((p) => chave(p.tipo).startsWith("receb") && p.id_conta === c.id_interno && !sim(p.cancelado))).length;
  if (contasSemNada) avisos.push(`${contasSemNada} conta(s) a receber sem pagamento e sem saldo em aberto no sistema antigo ficam de fora.`);

  // O que o Bunker não tem ------------------------------------------------
  const bandeiras = ler("bandeiras.csv").length;
  if (bandeiras) avisos.push(`Bandeiras de cartão (${bandeiras}) não entram: o Bunker guarda só a máquina e a forma de pagamento.`);
  const pdv = ler("pdv.csv").length;
  if (pdv) avisos.push(`${pdv} venda(s) do PDV não entram: o formato do PDV ainda não está mapeado.`);
  if (apagados) avisos.push(`${apagados} registro(s) apagados no sistema antigo ficam de fora.`);

  return {
    dados,
    lidos: {
      clientes: dados.clientes.length,
      motos: dados.motos.length,
      fornecedores: dados.fornecedores.length,
      produtos: dados.produtos.length,
      servicos: dados.servicos.length,
      maquinas: dados.maquinas.length,
      os: dados.os.length,
      itens_os: itensLidos,
      lancamentos: dados.lancamentos.length,
    },
    erros,
    avisos,
  };
}

/** Lê o ZIP do backup e converte. Erro de formato vira exceção com a lista de problemas. */
export async function lerBackupOficinaSystem(bytes: Uint8Array): Promise<ResultadoConversao> {
  const { lerZip } = await import("@/lib/zip");
  const zip = await lerZip(bytes);
  const arquivos = new Map([...zip].filter(([n]) => n.endsWith(".csv")).map(([n, b]) => [n, textoDoArquivo(b)]));
  const problemas = conferirFormato(arquivos);
  if (problemas.length) throw new Error(problemas.join("\n"));
  return converterBackup(arquivos);
}
