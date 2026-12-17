import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { FormAcao } from "@/components/form-acao";
import { dataHora } from "@/lib/formato";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { desfazerImportacao } from "./actions";
import { Importador } from "./importador";

export const metadata: Metadata = { title: "Importar planilha" };

export default async function PaginaImportar() {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("lancamentos")
    .select("importacao_id, observacoes, criado_em")
    .not("importacao_id", "is", null)
    .order("criado_em", { ascending: false })
    .limit(20000);
  const grupos = new Map<string, { arquivo: string; quando: string; quantidade: number }>();
  (data ?? []).forEach((l) => {
    const g = grupos.get(l.importacao_id) ?? { arquivo: (l.observacoes ?? "").replace("Importado de ", ""), quando: l.criado_em, quantidade: 0 };
    g.quantidade++;
    grupos.set(l.importacao_id, g);
  });

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/financeiro" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Dashboard financeiro
      </Link>
      <h1 className="titulo-pagina mt-2">Importar planilha</h1>
      <p className="mt-1 mb-6 text-apagado">
        Traga o histórico da planilha do Excel para o sistema. Nada é gravado antes de você conferir a prévia, e cada importação pode ser desfeita.
      </p>
      <Importador />

      {grupos.size > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Importações feitas</h2>
          <ul className="space-y-2">
            {[...grupos.entries()].map(([id, g]) => (
              <li key={id} className="cartao flex flex-wrap items-center gap-3 p-4 text-sm">
                <span className="text-papel">{g.arquivo || "Planilha"}</span>
                <span className="text-apagado">{dataHora(g.quando)} · {g.quantidade} lançamentos</span>
                <FormAcao acao={desfazerImportacao} className="ml-auto" botao="Desfazer" enviando="Apagando..." botaoClasse="botao-secundario">
                  <input type="hidden" name="id" value={id} />
                </FormAcao>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
