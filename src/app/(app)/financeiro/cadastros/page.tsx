import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Campo, FormAcao } from "@/components/form-acao";
import { FORMAS, LISTA_FORMAS } from "@/lib/dinheiro";
import { numeroCampo } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Categoria, Conta, MaquinaCartao } from "@/lib/tipos";
import { salvarCategoria, salvarConta, salvarMaquina } from "./actions";

export const metadata: Metadata = { title: "Contas e categorias" };

const TIPOS_CONTA = { caixa: "Caixa (gaveta)", banco: "Banco", maquininha: "Maquininha", outro: "Outro" };

function FormConta({ c }: { c?: Conta }) {
  return (
    <FormAcao acao={salvarConta} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" limpar={!c} botao={c ? "Salvar" : "Criar conta"}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <Campo rotulo="Nome" name="nome" defaultValue={c?.nome} required id={`nome-${c?.id ?? "nova"}`} />
      <div>
        <label className="rotulo" htmlFor={`tipo-${c?.id ?? "nova"}`}>Tipo</label>
        <select id={`tipo-${c?.id ?? "nova"}`} name="tipo" className="campo" defaultValue={c?.tipo ?? "banco"}>
          {Object.entries(TIPOS_CONTA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
      </div>
      <Campo rotulo="Saldo inicial (R$)" name="saldo_inicial" inputMode="decimal" defaultValue={c ? numeroCampo(c.saldo_inicial) : "0"} id={`saldo-${c?.id ?? "nova"}`} />
      {c && (
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
          <input type="checkbox" name="ativo" defaultChecked={c.ativo} className="size-4 accent-amarelo" /> Ativa
        </label>
      )}
      <fieldset className="sm:col-span-full">
        <legend className="rotulo">Formas que caem nessa conta</legend>
        <div className="flex flex-wrap gap-3">
          {LISTA_FORMAS.map((f) => (
            <label key={f} className="flex items-center gap-1.5 text-sm text-texto">
              <input type="checkbox" name="formas" value={f} defaultChecked={c?.formas.includes(f)} className="size-4 accent-amarelo" /> {FORMAS[f]}
            </label>
          ))}
        </div>
      </fieldset>
    </FormAcao>
  );
}

function FormMaquina({ m, contas }: { m?: MaquinaCartao; contas: Conta[] }) {
  const k = m?.id ?? "nova";
  return (
    <FormAcao acao={salvarMaquina} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" limpar={!m} botao={m ? "Salvar" : "Criar máquina"}>
      {m && <input type="hidden" name="id" value={m.id} />}
      <Campo rotulo="Nome" name="nome" defaultValue={m?.nome} required id={`mn-${k}`} />
      <Campo rotulo="Operadora" name="operadora" defaultValue={m?.operadora ?? ""} placeholder="Stone, Cielo, Rede..." id={`mo-${k}`} />
      <div>
        <label className="rotulo" htmlFor={`mc-${k}`}>Conta onde cai</label>
        <select id={`mc-${k}`} name="conta_id" className="campo" defaultValue={m?.conta_id ?? ""}>
          <option value="">—</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </div>
      <Campo rotulo="Taxa débito (%)" name="taxa_debito" inputMode="decimal" defaultValue={m ? numeroCampo(m.taxa_debito) : "0"} id={`md-${k}`} />
      <Campo rotulo="Taxa crédito à vista (%)" name="taxa_credito" inputMode="decimal" defaultValue={m ? numeroCampo(m.taxa_credito) : "0"} id={`mv-${k}`} />
      <Campo rotulo="Taxa crédito parcelado (%)" name="taxa_parcelado" inputMode="decimal" defaultValue={m ? numeroCampo(m.taxa_parcelado) : "0"} id={`mp-${k}`} />
      <Campo rotulo="Dias p/ cair no débito" name="dias_debito" inputMode="numeric" defaultValue={m ? String(m.dias_debito) : "1"} id={`mdd-${k}`} />
      <Campo rotulo="Dias p/ cair no crédito" name="dias_credito" inputMode="numeric" defaultValue={m ? String(m.dias_credito) : "30"} id={`mdc-${k}`} />
      <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
        <input type="checkbox" name="parcelado_antecipado" defaultChecked={m?.parcelado_antecipado ?? false} className="size-4 accent-amarelo" /> Parcelado cai de uma vez
      </label>
      {m && (
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
          <input type="checkbox" name="ativo" defaultChecked={m.ativo} className="size-4 accent-amarelo" /> Ativa
        </label>
      )}
    </FormAcao>
  );
}

export default async function PaginaCadastrosFinanceiro() {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const [{ data: contas }, { data: categorias }, { data: maquinas }] = await Promise.all([
    supabase.from("contas").select("*").order("nome"),
    supabase.from("categorias").select("*").order("tipo").order("nome"),
    supabase.from("maquinas_cartao").select("*").order("nome"),
  ]);

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/financeiro" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Dashboard financeiro
      </Link>
      <h1 className="titulo-pagina mt-2">Contas e categorias</h1>

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Contas</h2>
      <p className="mb-3 text-sm text-apagado">Onde o dinheiro fica. O recebimento da OS escolhe a conta sozinho pela forma de pagamento.</p>
      <div className="space-y-3">
        {((contas ?? []) as Conta[]).map((c) => (
          <details key={c.id} className="cartao">
            <summary className="cursor-pointer p-4 text-papel">{c.nome} <span className="text-sm text-apagado">· {TIPOS_CONTA[c.tipo as keyof typeof TIPOS_CONTA]}{!c.ativo && " · inativa"}</span></summary>
            <div className="border-t border-borda p-4"><FormConta c={c} /></div>
          </details>
        ))}
        <details className="cartao">
          <summary className="cursor-pointer p-4 font-medium text-amarelo">+ Nova conta</summary>
          <div className="border-t border-borda p-4"><FormConta /></div>
        </details>
      </div>

      <h2 className="mt-10 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Máquinas de cartão</h2>
      <p className="mb-3 text-sm text-apagado">Cadastre as taxas de cada máquina. No recebimento da OS, escolher a máquina grava quanto ficou de taxa.</p>
      <div className="space-y-3">
        {((maquinas ?? []) as MaquinaCartao[]).map((m) => (
          <details key={m.id} className="cartao">
            <summary className="cursor-pointer p-4 text-papel">{m.nome} <span className="text-sm text-apagado">· débito {numeroCampo(m.taxa_debito)}% · crédito {numeroCampo(m.taxa_credito)}%{!m.ativo && " · inativa"}</span></summary>
            <div className="border-t border-borda p-4"><FormMaquina m={m} contas={(contas ?? []) as Conta[]} /></div>
          </details>
        ))}
        <details className="cartao">
          <summary className="cursor-pointer p-4 font-medium text-amarelo">+ Nova máquina</summary>
          <div className="border-t border-borda p-4"><FormMaquina contas={(contas ?? []) as Conta[]} /></div>
        </details>
      </div>

      <h2 className="mt-10 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Categorias</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        {(["saida", "entrada"] as const).map((t) => (
          <section key={t}>
            <h3 className="mb-2 text-sm font-semibold uppercase text-apagado">{t === "saida" ? "Saídas" : "Entradas"}</h3>
            <ul className="space-y-2">
              {((categorias ?? []) as Categoria[]).filter((c) => c.tipo === t).map((c) => (
                <li key={c.id} className="cartao p-3">
                  <FormAcao acao={salvarCategoria} className="flex flex-wrap items-center gap-2" botaoClasse="botao-secundario">
                    <input type="hidden" name="id" value={c.id} />
                    <input name="nome" defaultValue={c.nome} aria-label="Nome da categoria" className="campo min-w-0 flex-1" />
                    <label className="flex items-center gap-1 text-xs text-apagado">
                      <input type="checkbox" name="ativo" defaultChecked={c.ativo} className="accent-amarelo" /> ativa
                    </label>
                  </FormAcao>
                </li>
              ))}
            </ul>
            <FormAcao acao={salvarCategoria} className="mt-3 flex flex-wrap items-end gap-2" botao="Adicionar" limpar>
              <input type="hidden" name="tipo" value={t} />
              <input name="nome" placeholder="Nova categoria" aria-label="Nova categoria" className="campo min-w-0 flex-1" />
            </FormAcao>
          </section>
        ))}
      </div>
    </div>
  );
}
