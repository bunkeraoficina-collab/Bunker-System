import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoAcao } from "@/components/botao-acao";
import { dataHora, moeda } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Conta, Venda } from "@/lib/tipos";
import { cancelarVenda } from "./actions";
import { PDV } from "./pdv";

export const metadata: Metadata = { title: "Balcão" };

export default async function PaginaBalcao() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  const supabase = await criarClienteServidor();
  const [{ data: produtos }, { data: contas }, { data: clientes }, { data: vendas }, { data: caixa }] = await Promise.all([
    supabase.from("produtos").select("id, descricao, codigo, preco_venda, preco_balcao, estoque_atual").eq("ativo", true).order("descricao").limit(3000),
    supabase.from("contas").select("*").eq("ativo", true),
    supabase.from("clientes").select("id, nome").eq("ativo", true).order("nome").limit(3000),
    supabase.from("vendas").select("*, clientes(nome)").order("criado_em", { ascending: false }).limit(20),
    supabase.from("caixas").select("id").is("fechado_em", null).maybeSingle(),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="titulo-pagina">Balcão</h1>
      <p className="mt-1 text-apagado">Venda de peças sem OS. Sai do estoque e entra no caixa do dia{caixa ? "" : " (o caixa está fechado: só dá para receber em formas que não são dinheiro)"}.</p>
      <div className="mt-6">
        <PDV produtos={produtos ?? []} contas={(contas ?? []) as Conta[]} clientes={clientes ?? []} />
      </div>

      <h2 className="mt-10 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Últimas vendas</h2>
      <ul className="cartao divide-y divide-borda text-sm">
        {(vendas ?? []).length === 0 && <li className="p-4 text-apagado">Nenhuma venda ainda.</li>}
        {((vendas ?? []) as (Venda & { clientes: { nome: string } | null })[]).map((v) => (
          <li key={v.id} className={`flex flex-wrap items-center gap-3 px-4 py-2 ${v.situacao === "cancelada" ? "text-apagado line-through" : ""}`}>
            <span className="font-mono text-amarelo">#{v.numero}</span>
            <span className="text-apagado">{dataHora(v.criado_em)}</span>
            <span>{v.clientes?.nome ?? "Consumidor"}</span>
            <span className="ml-auto font-mono">{moeda(v.total)}</span>
            {u.perfil === "dono" && v.situacao === "concluida" && (
              <BotaoAcao acao={cancelarVenda} campos={{ id: v.id }} className="text-xs text-apagado hover:text-ferrugem">cancelar</BotaoAcao>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
