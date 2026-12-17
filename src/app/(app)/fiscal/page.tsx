import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BotaoAcao } from "@/components/botao-acao";
import { Campo, FormAcao } from "@/components/form-acao";
import { hojeISO } from "@/lib/dinheiro";
import { NOMES_NOTA, type ConfigFiscal, type TipoNota } from "@/lib/fiscal/emissor";
import { data, moeda } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { cancelarNota, registrarNota, salvarConfigFiscal } from "./actions";

export const metadata: Metadata = { title: "Notas fiscais" };

type Nota = { id: string; tipo: TipoNota; situacao: string; numero: string | null; valor: number; emitida_em: string; link_pdf: string | null; os_id: string | null; clientes: { nome: string } | null; ordens_servico: { numero: number } | null };

export default async function PaginaFiscal() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const supabase = await criarClienteServidor();
  const [{ data: notas }, { data: cfg }, { data: semNota }] = await Promise.all([
    supabase.from("notas_fiscais").select("id, tipo, situacao, numero, valor, emitida_em, link_pdf, os_id, clientes(nome), ordens_servico(numero)").order("emitida_em", { ascending: false }).limit(200),
    supabase.from("configuracoes").select("valor").eq("chave", "fiscal").maybeSingle(),
    supabase.from("ordens_servico").select("id, numero, total_liquido, clientes(nome), notas_fiscais(id)").eq("situacao", "entregue").order("finalizada_em", { ascending: false }).limit(60),
  ]);
  const conf = (cfg?.valor ?? {}) as ConfigFiscal;
  const pendentes = ((semNota ?? []) as unknown as { id: string; numero: number; total_liquido: number; clientes: { nome: string } | null; notas_fiscais: { id: string }[] }[]).filter((o) => o.notas_fiscais.length === 0);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Notas fiscais</h1>
      <p className="mt-1 text-apagado">
        Por enquanto a nota é emitida fora (portal da prefeitura, NFS-e Nacional ou programa do contador) e registrada aqui. A emissão direta pelo sistema entra quando o contador definir regime e emissor.
      </p>

      {pendentes.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 font-display text-lg font-bold uppercase text-papel">OS entregues sem nota</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {pendentes.map((o) => (
              <li key={o.id}><Link href={`/os/${o.id}`} className="botao-secundario">#{o.numero} · {o.clientes?.nome} · {moeda(o.total_liquido)}</Link></li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Registrar nota emitida</h2>
      <FormAcao acao={registrarNota} className="cartao grid gap-3 p-4 sm:grid-cols-4" botao="Registrar" limpar>
        <div>
          <label className="rotulo" htmlFor="tipo">Tipo</label>
          <select id="tipo" name="tipo" className="campo" defaultValue="nfse">
            {(Object.keys(NOMES_NOTA) as TipoNota[]).map((t) => <option key={t} value={t}>{NOMES_NOTA[t]}</option>)}
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="os_id">OS</label>
          <select id="os_id" name="os_id" className="campo" defaultValue="">
            <option value="">—</option>
            {pendentes.map((o) => <option key={o.id} value={o.id}>#{o.numero} · {o.clientes?.nome}</option>)}
          </select>
        </div>
        <Campo rotulo="Número" name="numero" />
        <Campo rotulo="Valor (R$)" name="valor" inputMode="decimal" required />
        <Campo rotulo="Emitida em" name="emitida_em" type="date" defaultValue={hojeISO()} />
        <Campo rotulo="Chave de acesso / código" name="chave" className="sm:col-span-2" />
        <Campo rotulo="Link do PDF (https://)" name="link_pdf" type="url" />
      </FormAcao>

      <ul className="mt-6 space-y-2">
        {((notas ?? []) as unknown as Nota[]).map((n) => (
          <li key={n.id} className={`cartao flex flex-wrap items-center gap-3 p-3 text-sm ${n.situacao === "cancelada" ? "text-apagado line-through" : ""}`}>
            <span className="rounded bg-parede px-1.5 text-xs">{NOMES_NOTA[n.tipo]}</span>
            <span className="font-mono">{n.numero ? `nº ${n.numero}` : "sem número"}</span>
            <span className="text-apagado">{data(n.emitida_em)}</span>
            <span>{n.clientes?.nome}</span>
            {n.os_id && <Link href={`/os/${n.os_id}`} className="text-amarelo">OS #{n.ordens_servico?.numero}</Link>}
            {n.link_pdf && <a href={n.link_pdf} target="_blank" rel="noreferrer" className="text-amarelo">PDF</a>}
            <span className="ml-auto font-mono">{moeda(n.valor)}</span>
            {n.situacao !== "cancelada" && <BotaoAcao acao={cancelarNota} campos={{ id: n.id }} className="text-xs text-apagado hover:text-ferrugem">cancelar</BotaoAcao>}
          </li>
        ))}
      </ul>

      {u.perfil === "dono" && (
        <>
          <h2 className="mt-10 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Dados fiscais da oficina</h2>
          <p className="mb-3 text-sm text-apagado">Preencha com o contador. Ficam guardados para quando a emissão automática for ligada.</p>
          <FormAcao acao={salvarConfigFiscal} className="cartao grid gap-3 p-4 sm:grid-cols-3">
            <Campo rotulo="CNPJ" name="cnpj" defaultValue={conf.cnpj ?? ""} />
            <Campo rotulo="Razão social" name="razao_social" defaultValue={conf.razao_social ?? ""} className="sm:col-span-2" />
            <Campo rotulo="Inscrição municipal" name="inscricao_municipal" defaultValue={conf.inscricao_municipal ?? ""} />
            <Campo rotulo="Inscrição estadual" name="inscricao_estadual" defaultValue={conf.inscricao_estadual ?? ""} />
            <Campo rotulo="Município" name="municipio" defaultValue={conf.municipio ?? ""} />
            <div>
              <label className="rotulo" htmlFor="regime">Regime</label>
              <select id="regime" name="regime" className="campo" defaultValue={conf.regime ?? ""}>
                <option value="">—</option><option value="mei">MEI</option><option value="simples">Simples Nacional</option><option value="presumido">Lucro Presumido</option><option value="real">Lucro Real</option>
              </select>
            </div>
            <Campo rotulo="Código do serviço" name="codigo_servico" defaultValue={conf.codigo_servico ?? ""} />
            <Campo rotulo="Alíquota ISS (%)" name="aliquota_iss" inputMode="decimal" defaultValue={conf.aliquota_iss ?? ""} />
            <div>
              <label className="rotulo" htmlFor="ambiente">Ambiente</label>
              <select id="ambiente" name="ambiente" className="campo" defaultValue={conf.ambiente ?? "homologacao"}>
                <option value="homologacao">Homologação (teste)</option><option value="producao">Produção</option>
              </select>
            </div>
          </FormAcao>
        </>
      )}
    </div>
  );
}
