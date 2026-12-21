"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FORMATO, ROTULOS, lerBackupOficinaSystem, type ResultadoConversao, type TipoImportado } from "@/lib/importar-oficinasystem";
import { criarClienteNavegador } from "@/lib/supabase/client";

type Modo = "adicionar" | "sobrescrever";
type Contagem = { novos: number; iguais: number; renumeradas?: number };
type Previa = Partial<Record<TipoImportado, Contagem>>;

const TIPOS: TipoImportado[] = ["clientes", "motos", "fornecedores", "produtos", "servicos", "maquinas", "os", "itens_os", "lancamentos"];

/** Arquivo do ZIP → tipo, para contar as linhas com erro de cada um. */
const TIPO_DO_ARQUIVO: Record<string, TipoImportado> = {
  "clientes.csv": "clientes",
  "veiculos.csv": "motos",
  "fornecedores.csv": "fornecedores",
  "produtos.csv": "produtos",
  "servicos.csv": "servicos",
  "maquinas.csv": "maquinas",
  "os.csv": "os",
  "os_itens.csv": "itens_os",
  "contas_receber.csv": "lancamentos",
  "contas_pagar.csv": "lancamentos",
  "contas_pagamentos.csv": "lancamentos",
};

const traduzir = (msg: string) =>
  /Failed to fetch|NetworkError|Load failed/i.test(msg) ? "Sem conexão com o servidor. Confira a internet e tente de novo." : msg;

/** Importação do backup do OficinaSystem: lê o ZIP, mostra a prévia e grava numa transação só. */
export function Importador() {
  const router = useRouter();
  const [arquivo, setArquivo] = useState("");
  const [lido, setLido] = useState<ResultadoConversao | null>(null);
  const [modo, setModo] = useState<Modo>("adicionar");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [confirmacao, setConfirmacao] = useState("");
  const [ocupado, setOcupado] = useState<"" | "lendo" | "previa" | "gravando">("");
  const [estado, setEstado] = useState<{ erro?: string; ok?: string }>({});

  async function abrir(f: File) {
    setEstado({});
    setLido(null);
    setPrevia(null);
    setArquivo(f.name);
    setOcupado("lendo");
    try {
      setLido(await lerBackupOficinaSystem(new Uint8Array(await f.arrayBuffer())));
    } catch (e) {
      setEstado({ erro: `Esse arquivo não está no formato do backup do OficinaSystem.\n${e instanceof Error ? e.message : ""}` });
    } finally {
      setOcupado("");
    }
  }

  async function chamar(aplicar: boolean): Promise<Previa | null> {
    if (!lido) return null;
    const { data, error } = await criarClienteNavegador().rpc("importar_dados", {
      p_dados: lido.dados,
      p_modo: modo,
      p_aplicar: aplicar,
      p_arquivo: arquivo,
    });
    if (error) throw new Error(error.message);
    return data as Previa;
  }

  async function conferir() {
    setEstado({});
    setOcupado("previa");
    try {
      setPrevia(await chamar(false));
    } catch (e) {
      setEstado({ erro: `A prévia não deu certo: ${traduzir(e instanceof Error ? e.message : String(e))}` });
    } finally {
      setOcupado("");
    }
  }

  async function importar() {
    setEstado({});
    setOcupado("gravando");
    try {
      const r = await chamar(true);
      const novos = TIPOS.filter((t) => t !== "itens_os").reduce((s, t) => s + (r?.[t]?.novos ?? 0), 0);
      setEstado({ ok: `Importação feita: ${novos} registros novos. Confira os cadastros; se algo ficou errado, use Desfazer logo abaixo.` });
      setLido(null);
      setPrevia(null);
      setConfirmacao("");
      router.refresh();
    } catch (e) {
      setEstado({ erro: `Nada foi gravado: ${traduzir(e instanceof Error ? e.message : String(e))}` });
    } finally {
      setOcupado("");
    }
  }

  const errosPorTipo = new Map<TipoImportado, number>();
  lido?.erros.forEach((e) => {
    const t = TIPO_DO_ARQUIVO[e.arquivo];
    if (t) errosPorTipo.set(t, (errosPorTipo.get(t) ?? 0) + 1);
  });
  const podeGravar = previa && (modo === "adicionar" || confirmacao.trim().toUpperCase() === "SOBRESCREVER");

  return (
    <div className="space-y-5">
      <div className="cartao p-5">
        <label className="rotulo" htmlFor="arquivo-zip">1. Escolha o ZIP do backup</label>
        <input id="arquivo-zip" type="file" accept=".zip,application/zip" className="campo" disabled={!!ocupado}
          onChange={(e) => e.target.files?.[0] && abrir(e.target.files[0])} />
        <p className="mt-2 text-xs text-apagado">
          Formato: um CSV por tipo, separado por ponto e vírgula ({Object.keys(FORMATO).join(", ")}). Os arquivos de bandeiras e PDV podem faltar.
        </p>
        {ocupado === "lendo" && <p className="mt-3 text-sm text-amarelo" role="status">Lendo o arquivo...</p>}
        {estado.erro && <p className="mt-3 whitespace-pre-line text-sm text-ferrugem" role="alert">{estado.erro}</p>}
        {estado.ok && <p className="mt-3 text-sm text-verde" role="status">{estado.ok}</p>}
      </div>

      {lido && (
        <div className="cartao space-y-4 p-5">
          <p className="rotulo">2. Escolha como importar</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ["adicionar", "Adicionar", "Compara com o que já está no sistema e só traz o que é novo. Nada do que existe é apagado ou alterado. Chaves: CPF/CNPJ (ou nome) do cliente, placa da moto, código (ou nome e marca) da peça, nome do serviço, CNPJ (ou nome) do fornecedor, número + placa da OS."],
              ["sobrescrever", "Sobrescrever", "Apaga clientes, motos, OS, peças, serviços, fornecedores, máquinas, lançamentos, agenda, compras, vendas e estoque, e põe no lugar o que está no arquivo. Ficam: usuários, configurações, contas, categorias e lançamentos fixos."],
            ] as [Modo, string, string][]).map(([valor, titulo, texto]) => (
              <label key={valor} className={`cartao cursor-pointer p-4 ${modo === valor ? "ring-2 ring-amarelo" : ""}`}>
                <span className="flex items-center gap-2 font-medium text-papel">
                  <input type="radio" name="modo" value={valor} checked={modo === valor} disabled={!!ocupado}
                    onChange={() => { setModo(valor); setPrevia(null); setConfirmacao(""); }} />
                  {titulo}
                </span>
                <span className="mt-1 block text-sm text-apagado">{texto}</span>
              </label>
            ))}
          </div>

          {lido.avisos.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-apagado">
              {lido.avisos.map((a) => <li key={a}>{a}</li>)}
            </ul>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-apagado">
                  <th className="py-1 pr-3 font-normal">Tipo</th>
                  <th className="py-1 pr-3 text-right font-normal">No arquivo</th>
                  <th className="py-1 pr-3 text-right font-normal">Novos</th>
                  <th className="py-1 pr-3 text-right font-normal">Já existem</th>
                  <th className="py-1 text-right font-normal">Com erro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {TIPOS.map((t) => (
                  <tr key={t}>
                    <td className="py-1.5 pr-3 text-papel">{ROTULOS[t]}</td>
                    <td className="py-1.5 pr-3 text-right">{lido.lidos[t]}</td>
                    <td className="py-1.5 pr-3 text-right text-verde">{previa ? previa[t]?.novos ?? 0 : "—"}</td>
                    <td className="py-1.5 pr-3 text-right">
                      {previa ? previa[t]?.iguais ?? 0 : "—"}
                      {previa?.[t]?.renumeradas ? <span className="block text-xs text-amarelo">{previa[t]!.renumeradas} com número novo</span> : null}
                    </td>
                    <td className={`py-1.5 text-right ${errosPorTipo.get(t) ? "text-ferrugem" : ""}`}>{errosPorTipo.get(t) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {lido.erros.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-ferrugem">{lido.erros.length} linha(s) com erro ficam de fora. Ver quais</summary>
              <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto text-apagado">
                {lido.erros.slice(0, 300).map((e, i) => <li key={i}>{e.arquivo}, linha {e.linha}: {e.erro}</li>)}
              </ul>
            </details>
          )}

          {!previa ? (
            <button type="button" className="botao" onClick={conferir} disabled={!!ocupado}>
              {ocupado === "previa" ? "Conferindo..." : "3. Conferir prévia"}
            </button>
          ) : (
            <div className="space-y-3">
              {modo === "sobrescrever" && (
                <div>
                  <label className="rotulo" htmlFor="confirma">Para sobrescrever tudo, digite SOBRESCREVER</label>
                  <input id="confirma" className="campo max-w-xs" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="off" />
                </div>
              )}
              <div className="flex flex-wrap gap-3">
                <button type="button" className="botao" onClick={importar} disabled={!podeGravar || !!ocupado}>
                  {ocupado === "gravando" ? "Gravando..." : modo === "sobrescrever" ? "4. Sobrescrever agora" : "4. Importar agora"}
                </button>
                <button type="button" className="botao-secundario" onClick={() => setPrevia(null)} disabled={!!ocupado}>Refazer prévia</button>
              </div>
              <p className="text-xs text-apagado">Antes de gravar, o sistema guarda uma cópia de como tudo está agora. Se der problema, é só clicar em Desfazer.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Volta o sistema para a cópia feita antes da importação. */
export function BotaoDesfazer({ id }: { id: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  async function desfazer() {
    if (!window.confirm("Desfazer esta importação? O sistema volta para como estava antes dela, e o que foi feito depois também se perde.")) return;
    setOcupado(true);
    setErro("");
    const { error } = await criarClienteNavegador().rpc("desfazer_importacao", { p_id: id });
    setOcupado(false);
    if (error) setErro(traduzir(error.message));
    else router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" className="botao-secundario" onClick={desfazer} disabled={ocupado}>{ocupado ? "Desfazendo..." : "Desfazer"}</button>
      {erro && <p className="text-xs text-ferrugem" role="alert">{erro}</p>}
    </div>
  );
}
