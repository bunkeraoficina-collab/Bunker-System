import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { dataHora } from "@/lib/formato";
import { ROTULOS, type TipoImportado } from "@/lib/importar-oficinasystem";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { BotaoDesfazer, Importador } from "./importador";

export const metadata: Metadata = { title: "Importar dados" };

type Resumo = Partial<Record<TipoImportado, { novos: number; iguais: number }>>;

export default async function PaginaImportarDados() {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const [{ data: importacoes }, { data: equipe }] = await Promise.all([
    supabase
      .from("importacoes_dados")
      .select("id, arquivo, modo, resumo, criado_em, criado_por, desfeita_em")
      .order("criado_em", { ascending: false })
      .limit(30),
    supabase.from("usuarios").select("id, nome"),
  ]);
  const nome = new Map((equipe ?? []).map((u) => [u.id, u.nome]));
  const lista = importacoes ?? [];
  const desfazivel = lista.find((i) => !i.desfeita_em)?.id;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/configuracoes" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
        <ArrowLeft size={16} aria-hidden /> Configurações
      </Link>
      <h1 className="titulo-pagina mt-2">Importar dados</h1>
      <p className="mt-1 mb-6 text-apagado">
        Traz clientes, motos, OS, peças, serviços, fornecedores e o financeiro do backup do OficinaSystem (o ZIP com um CSV por tipo).
        Nada é gravado antes de você conferir a prévia. Antes de gravar, o sistema guarda uma cópia de tudo como está, para o botão Desfazer (a cópia fica no mesmo banco: não substitui a Exportação de dados).
      </p>

      <Importador />

      {lista.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Importações feitas</h2>
          <ul className="space-y-2">
            {lista.map((imp) => {
              const r = (imp.resumo ?? {}) as Resumo;
              const partes = (["clientes", "motos", "os", "produtos", "servicos", "lancamentos"] as TipoImportado[])
                .filter((t) => r[t]?.novos)
                .map((t) => `${r[t]!.novos} ${ROTULOS[t].toLowerCase()}`);
              return (
                <li key={imp.id} className="cartao flex flex-wrap items-center gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-papel">
                      {imp.modo === "sobrescrever" ? "Sobrescreveu" : "Adicionou"} · {imp.arquivo || "backup"}
                      {imp.desfeita_em && <span className="ml-2 text-ferrugem">desfeita em {dataHora(imp.desfeita_em)}</span>}
                    </p>
                    <p className="text-apagado">
                      {dataHora(imp.criado_em)}{imp.criado_por && nome.get(imp.criado_por) ? ` por ${nome.get(imp.criado_por)}` : ""} · {partes.join(", ") || "nada novo"}
                    </p>
                  </div>
                  {imp.id === desfazivel && <BotaoDesfazer id={imp.id} />}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-apagado">
            Desfazer de uma importação Adicionar apaga só o que ela trouxe; é recusado se algum desses registros foi alterado depois ou se algo novo
            (um recebimento, uma OS) usa esses dados. Desfazer de um Sobrescrever volta a cópia de antes e é recusado se houve qualquer alteração depois.
            Assim nenhum trabalho feito depois da importação se perde. Só dá para desfazer a mais recente; para voltar mais, desfaça uma de cada vez.
          </p>
        </section>
      )}
    </div>
  );
}
