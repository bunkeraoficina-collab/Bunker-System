import type { Metadata } from "next";
import Link from "next/link";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Kit } from "@/lib/tipos";
import { salvarKit } from "./actions";

export const metadata: Metadata = { title: "Kits de revisão" };

export default async function PaginaKits() {
  const u = await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("kits").select("*, itens_kit(count)").order("nome");
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="titulo-pagina">Kits de revisão</h1>
      <p className="mt-1 text-apagado">Ex.: &quot;Revisão 10.000 km CG 160&quot;. Na OS, escolha o kit e as peças e serviços entram de uma vez, com o preço do dia.</p>
      <ul className="mt-6 space-y-2">
        {((data ?? []) as (Kit & { itens_kit: { count: number }[] })[]).map((k) => (
          <li key={k.id}>
            <Link href={`/kits/${k.id}`} className="cartao flex flex-wrap items-center gap-3 p-4 hover:border-aco">
              <span className={k.ativo ? "text-papel" : "text-apagado line-through"}>{k.nome}</span>
              {k.modelos && <span className="text-sm text-apagado">{k.modelos}</span>}
              <span className="ml-auto text-sm text-apagado">{k.itens_kit?.[0]?.count ?? 0} itens</span>
            </Link>
          </li>
        ))}
      </ul>
      {u.perfil !== "mecanico" && (
        <>
          <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Novo kit</h2>
          <FormAcao acao={salvarKit} className="cartao grid gap-3 p-4 sm:grid-cols-2" botao="Criar kit">
            <Campo rotulo="Nome" name="nome" required />
            <Campo rotulo="Modelos (separados por vírgula)" name="modelos" placeholder="CG 160, Fan 160" />
            <AreaTexto rotulo="Observações" name="observacoes" className="sm:col-span-2" />
          </FormAcao>
        </>
      )}
    </div>
  );
}
