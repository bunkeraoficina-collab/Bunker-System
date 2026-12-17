"use client";

import { useState } from "react";
import { acharCabecalho, converter, lerCSV, sugerirMapeamento, type Celula, type LinhaComErro, type LinhaImportada, type Mapeamento } from "@/lib/importacao";
import { data, moeda } from "@/lib/formato";
import { importarLote } from "./actions";

type Aba = { nome: string; linhas: Celula[][] };

const CAMPOS: { chave: keyof Mapeamento; rotulo: string; obrigatorio?: boolean }[] = [
  { chave: "data", rotulo: "Data (do pagamento)", obrigatorio: true },
  { chave: "descricao", rotulo: "Descrição", obrigatorio: true },
  { chave: "valor", rotulo: "Valor", obrigatorio: true },
  { chave: "tipo", rotulo: "Entrada ou saída" },
  { chave: "categoria", rotulo: "Categoria" },
  { chave: "forma", rotulo: "Forma de pagamento" },
  { chave: "vencimento", rotulo: "Vencimento (se for diferente)" },
  { chave: "pago", rotulo: "Pago? (sim/não)" },
];

/** Importa a planilha do Excel (ou CSV) para lançamentos, com prévia antes de gravar. */
export function Importador() {
  const [arquivo, setArquivo] = useState("");
  const [abas, setAbas] = useState<Aba[]>([]);
  const [abaAtual, setAbaAtual] = useState(0);
  const [cabecalho, setCabecalho] = useState(0);
  const [mapa, setMapa] = useState<Partial<Mapeamento>>({ tipoFixo: "sinal" });
  const [criarCategorias, setCriarCategorias] = useState(true);
  const [estado, setEstado] = useState<{ erro?: string; ok?: string; progresso?: string }>({});
  const [enviando, setEnviando] = useState(false);

  const linhas = abas[abaAtual]?.linhas ?? [];
  const colunas = (linhas[cabecalho] ?? []).map((c, i) => String(c ?? "").trim() || `Coluna ${i + 1}`);
  const completo = mapa.data !== undefined && mapa.descricao !== undefined && mapa.valor !== undefined;
  const resultado: { ok: LinhaImportada[]; erros: LinhaComErro[] } | null = completo
    ? converter(linhas, cabecalho + 1, {
        tipo: null, categoria: null, forma: null, vencimento: null, pago: null, tipoFixo: "sinal",
        ...mapa,
      } as Mapeamento)
    : null;

  function escolherAba(lista: Aba[], i: number) {
    const h = acharCabecalho(lista[i]?.linhas ?? []);
    setAbaAtual(i);
    setCabecalho(h);
    setMapa({ tipoFixo: "sinal", ...sugerirMapeamento(lista[i]?.linhas[h] ?? []) });
  }

  async function abrir(f: File) {
    setEstado({});
    setArquivo(f.name);
    try {
      let lista: Aba[];
      if (/\.csv$|\.txt$/i.test(f.name)) {
        lista = [{ nome: f.name, linhas: lerCSV(await f.text()) }];
      } else {
        const { default: lerExcel } = await import("read-excel-file/browser");
        const folhas = await lerExcel(f);
        lista = folhas.map((s) => ({ nome: s.sheet, linhas: s.data as Celula[][] }));
      }
      setAbas(lista);
      escolherAba(lista, 0);
    } catch {
      setEstado({ erro: "Não deu para ler o arquivo. Use .xlsx (Excel) ou .csv. Arquivos .xls antigos: abra no Excel e salve como .xlsx." });
    }
  }

  async function importar() {
    if (!resultado || resultado.ok.length === 0) return;
    setEnviando(true);
    const id = crypto.randomUUID();
    let feitos = 0;
    try {
      for (let i = 0; i < resultado.ok.length; i += 500) {
        const lote = resultado.ok.slice(i, i + 500);
        const r = await importarLote(id, arquivo, lote, criarCategorias);
        if (r.erro) {
          setEstado({ erro: `${r.erro} (${feitos} linhas já gravadas; dá para desfazer abaixo.)` });
          return;
        }
        feitos += r.ok ?? 0;
        setEstado({ progresso: `${feitos} de ${resultado.ok.length}...` });
      }
      setEstado({ ok: `${feitos} lançamentos importados. Confira no dashboard; se algo ficou errado, desfaça abaixo e importe de novo.` });
      setAbas([]);
    } catch {
      setEstado({ erro: `A conexão caiu. ${feitos} linhas já gravadas; dá para desfazer abaixo.` });
    } finally {
      setEnviando(false);
    }
  }

  const entradas = resultado?.ok.filter((l) => l.tipo === "entrada") ?? [];
  const saidas = resultado?.ok.filter((l) => l.tipo === "saida") ?? [];

  return (
    <div className="space-y-5">
      <div className="cartao p-5">
        <label className="rotulo" htmlFor="arquivo">1. Escolha a planilha (.xlsx ou .csv)</label>
        <input id="arquivo" type="file" accept=".xlsx,.csv,.txt" className="campo" onChange={(e) => e.target.files?.[0] && abrir(e.target.files[0])} />
        {estado.erro && <p className="mt-3 text-sm text-ferrugem" role="alert">{estado.erro}</p>}
        {estado.ok && <p className="mt-3 text-sm text-verde" role="status">{estado.ok}</p>}
        {estado.progresso && <p className="mt-3 text-sm text-amarelo" role="status">Gravando {estado.progresso}</p>}
      </div>

      {abas.length > 0 && (
        <div className="cartao space-y-4 p-5">
          <p className="rotulo">2. Diga o que é cada coluna</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {abas.length > 1 && (
              <div>
                <label className="rotulo" htmlFor="aba">Aba</label>
                <select id="aba" className="campo" value={abaAtual} onChange={(e) => escolherAba(abas, Number(e.target.value))}>
                  {abas.map((a, i) => <option key={a.nome} value={i}>{a.nome}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="rotulo" htmlFor="cab">Linha do cabeçalho</label>
              <input id="cab" className="campo" type="number" min={1} value={cabecalho + 1} onChange={(e) => setCabecalho(Math.max(Number(e.target.value) - 1, 0))} />
            </div>
            {CAMPOS.map((c) => (
              <div key={c.chave}>
                <label className="rotulo" htmlFor={`m-${c.chave}`}>{c.rotulo}{c.obrigatorio && " *"}</label>
                <select
                  id={`m-${c.chave}`}
                  className="campo"
                  value={mapa[c.chave] === null || mapa[c.chave] === undefined ? "" : String(mapa[c.chave])}
                  onChange={(e) => setMapa({ ...mapa, [c.chave]: e.target.value === "" ? (c.obrigatorio ? undefined : null) : Number(e.target.value) })}
                >
                  <option value="">{c.obrigatorio ? "Escolha..." : "Não tem"}</option>
                  {colunas.map((n, i) => <option key={i} value={i}>{n}</option>)}
                </select>
              </div>
            ))}
            {(mapa.tipo === null || mapa.tipo === undefined) && (
              <div>
                <label className="rotulo" htmlFor="tipofixo">Sem coluna de tipo: como saber?</label>
                <select id="tipofixo" className="campo" value={mapa.tipoFixo} onChange={(e) => setMapa({ ...mapa, tipoFixo: e.target.value as Mapeamento["tipoFixo"] })}>
                  <option value="sinal">Valor negativo = saída</option>
                  <option value="saida">Tudo é saída</option>
                  <option value="entrada">Tudo é entrada</option>
                </select>
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-papel">
            <input type="checkbox" checked={criarCategorias} onChange={(e) => setCriarCategorias(e.target.checked)} className="size-4 accent-amarelo" />
            Criar as categorias da planilha que ainda não existem no sistema
          </label>
        </div>
      )}

      {resultado && (
        <div className="cartao space-y-4 p-5">
          <p className="rotulo">3. Confira e importe</p>
          <p className="text-sm text-texto">
            {resultado.ok.length} lançamentos prontos: {entradas.length} entradas ({moeda(entradas.reduce((s, l) => s + l.valor, 0))}) e{" "}
            {saidas.length} saídas ({moeda(saidas.reduce((s, l) => s + l.valor, 0))}).
            {resultado.erros.length > 0 && <span className="text-ferrugem"> {resultado.erros.length} linhas serão puladas.</span>}
          </p>
          {resultado.erros.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-apagado">Ver linhas puladas</summary>
              <ul className="mt-2 max-h-40 overflow-y-auto font-mono text-xs text-apagado">
                {resultado.erros.slice(0, 200).map((e) => <li key={e.linha}>Linha {e.linha}: {e.erro}</li>)}
              </ul>
            </details>
          )}
          <div className="overflow-x-auto rounded-md border border-borda">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-borda text-left text-xs uppercase text-apagado">
                <tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">Descrição</th><th className="px-3 py-2">Categoria</th><th className="px-3 py-2">Pago</th><th className="px-3 py-2 text-right">Valor</th></tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {resultado.ok.slice(0, 15).map((l, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 font-mono">{data(l.vencimento)}</td>
                    <td className="px-3 py-1.5 text-papel">{l.descricao}</td>
                    <td className="px-3 py-1.5 text-apagado">{l.categoria}</td>
                    <td className="px-3 py-1.5 text-apagado">{l.pago_em ? "sim" : "não"}</td>
                    <td className={`px-3 py-1.5 text-right font-mono ${l.tipo === "entrada" ? "text-verde" : "text-ferrugem"}`}>{l.tipo === "saida" ? "-" : ""}{moeda(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {resultado.ok.length > 15 && <p className="text-xs text-apagado">Mostrando 15 de {resultado.ok.length}.</p>}
          <button type="button" className="botao" disabled={enviando || resultado.ok.length === 0} onClick={importar}>
            {enviando ? "Importando..." : `Importar ${resultado.ok.length} lançamentos`}
          </button>
        </div>
      )}
    </div>
  );
}
