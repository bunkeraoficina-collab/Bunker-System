import type { Metadata } from "next";
import { itensDoChecklist } from "@/lib/checklist";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { FormularioConfiguracoes } from "./formulario";

export const metadata: Metadata = { title: "Configurações" };

export default async function PaginaConfiguracoes() {
  await exigirDono();
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("configuracoes").select("chave, valor");
  const cfg = Object.fromEntries((data ?? []).map((c) => [c.chave, c.valor]));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="titulo-pagina">Configurações</h1>
      <p className="mt-1 mb-6 text-apagado">
        Liga e desliga funções do sistema. Toda mudança aqui fica registrada no histórico.
      </p>
      <FormularioConfiguracoes
        nomeOficina={String(cfg.nome_oficina ?? "Bunker")}
        checklistAtivo={cfg.checklist_entrada_ativo === true}
        fotosAtivo={cfg.fotos_os_ativo === true}
        dadosOficina={typeof cfg.dados_oficina === "string" ? cfg.dados_oficina : ""}
        termosOS={typeof cfg.termos_os === "string" ? cfg.termos_os : ""}
        itensChecklist={itensDoChecklist(cfg.checklist_itens)}
        garantiaDias={typeof cfg.garantia_dias_padrao === "number" ? cfg.garantia_dias_padrao : 90}
        bloquearEstoqueNegativo={cfg.bloquear_estoque_negativo === true}
        revisaoMeses={typeof cfg.revisao_meses === "number" ? cfg.revisao_meses : 6}
      />
    </div>
  );
}
