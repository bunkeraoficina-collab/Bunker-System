import type { Metadata } from "next";
import Link from "next/link";
import { itensDoChecklist } from "@/lib/checklist";
import { exigirDono } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { HORARIO_PADRAO, MODELO_PRONTA_PADRAO } from "@/lib/whatsapp";
import { apiWhatsAppConfigurada } from "@/lib/whatsapp/cloud";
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
      <div className="cartao mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="font-medium text-papel">Exportação de dados</p>
          <p className="text-sm text-apagado">Baixa um ZIP com uma planilha (CSV) por tabela (clientes, motos, OS, financeiro, caixas, agenda, notas e o resto) e um manifesto com o total de cada uma, tudo do mesmo instante. Serve para conferir e guardar fora do sistema; a tela Importar dados não lê este arquivo. Guarde em lugar seguro: tem dados dos clientes.</p>
        </div>
        <Link href="/configuracoes/backup" prefetch={false} className="botao-secundario">Exportar dados (ZIP)</Link>
      </div>
      <div className="cartao mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="font-medium text-papel">Cópias de segurança</p>
          <p className="text-sm text-apagado">Cópia automática diária guardada fora do banco (Cloudflare), com as últimas 30 diárias e 12 mensais, e o registro de quem baixou.</p>
        </div>
        <Link href="/configuracoes/copias" className="botao-secundario">Ver cópias</Link>
      </div>
      <div className="cartao mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="font-medium text-papel">Importar dados</p>
          <p className="text-sm text-apagado">Traz o backup do OficinaSystem (ZIP com um CSV por tipo). Adicionar só o que é novo ou sobrescrever tudo, com prévia antes e botão de desfazer depois.</p>
        </div>
        <Link href="/configuracoes/importar" className="botao-secundario">Importar dados</Link>
      </div>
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
        zap={{
          modelo: typeof cfg.whatsapp_modelo_pronta === "string" ? cfg.whatsapp_modelo_pronta : MODELO_PRONTA_PADRAO,
          horario: typeof cfg.whatsapp_horario === "string" ? cfg.whatsapp_horario : HORARIO_PADRAO,
          apiAtivo: cfg.whatsapp_api_ativo === true,
          autoPronta: cfg.whatsapp_api_auto_pronta === true,
          modeloMeta: typeof cfg.whatsapp_api_modelo === "string" ? cfg.whatsapp_api_modelo : "moto_pronta",
          idiomaMeta: typeof cfg.whatsapp_api_idioma === "string" ? cfg.whatsapp_api_idioma : "pt_BR",
          chavesNaCloudflare: apiWhatsAppConfigurada(),
        }}
      />
    </div>
  );
}
