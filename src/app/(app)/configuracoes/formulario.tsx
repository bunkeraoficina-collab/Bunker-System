"use client";

import { useActionState } from "react";
import { CAMPOS_MODELO } from "@/lib/whatsapp";
import { salvarConfiguracoes, type Resultado } from "./actions";

type Zap = {
  modelo: string;
  horario: string;
  apiAtivo: boolean;
  autoPronta: boolean;
  modeloMeta: string;
  idiomaMeta: string;
  chavesNaCloudflare: boolean;
};

type Props = {
  nomeOficina: string;
  checklistAtivo: boolean;
  fotosAtivo: boolean;
  dadosOficina: string;
  termosOS: string;
  itensChecklist: string[];
  garantiaDias: number;
  revisaoMeses: number;
  bloquearEstoqueNegativo: boolean;
  zap: Zap;
};

function Chave({ nome, titulo, texto, ligado }: { nome: string; titulo: string; texto: string; ligado: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-borda p-4 hover:border-aco">
      <input type="checkbox" name={nome} defaultChecked={ligado} className="mt-1 size-4 accent-amarelo" />
      <span>
        <span className="block font-medium text-papel">{titulo}</span>
        <span className="block text-sm text-apagado">{texto}</span>
      </span>
    </label>
  );
}

export function FormularioConfiguracoes({ nomeOficina, checklistAtivo, fotosAtivo, dadosOficina, termosOS, itensChecklist, garantiaDias, revisaoMeses, bloquearEstoqueNegativo, zap }: Props) {
  const [r, acao, salvando] = useActionState<Resultado, FormData>(salvarConfiguracoes, {});

  return (
    <form action={acao} className="cartao space-y-5 p-5">
      <div className="max-w-sm">
        <label className="rotulo" htmlFor="nome_oficina">Nome da oficina</label>
        <input id="nome_oficina" name="nome_oficina" defaultValue={nomeOficina} required className="campo" />
      </div>

      <div>
        <label className="rotulo" htmlFor="dados_oficina">Dados no topo da OS impressa</label>
        <textarea id="dados_oficina" name="dados_oficina" rows={3} defaultValue={dadosOficina} className="campo" placeholder="Endereço · telefone · CNPJ" />
      </div>
      <div>
        <label className="rotulo" htmlFor="termos_os">Texto de garantia no rodapé da OS</label>
        <textarea id="termos_os" name="termos_os" rows={2} defaultValue={termosOS} className="campo" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="rotulo" htmlFor="garantia_dias_padrao">Garantia dos serviços (dias)</label>
          <input id="garantia_dias_padrao" name="garantia_dias_padrao" type="number" min={0} defaultValue={garantiaDias} className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="revisao_meses">Lembrar da revisão depois de (meses, 0 desliga)</label>
          <input id="revisao_meses" name="revisao_meses" type="number" min={0} defaultValue={revisaoMeses} className="campo" />
        </div>
      </div>

      <Chave
        nome="checklist_entrada_ativo"
        titulo="Checklist de entrada na OS"
        texto="Ao abrir uma OS, mostra campos para marcar km, combustível, avarias e itens deixados na moto. Opcional: deixe desligado se não usam."
        ligado={checklistAtivo}
      />
      <div>
        <label className="rotulo" htmlFor="checklist_itens">Itens do checklist (um por linha)</label>
        <textarea id="checklist_itens" name="checklist_itens" rows={6} defaultValue={itensChecklist.join("\n")} className="campo" />
      </div>
      <Chave
        nome="bloquear_estoque_negativo"
        titulo="Bloquear saída maior que o estoque"
        texto="Com isso ligado, o sistema não deixa vender nem entregar OS com peça sem saldo. Desligado, o saldo pode ficar negativo."
        ligado={bloquearEstoqueNegativo}
      />
      <Chave
        nome="fotos_os_ativo"
        titulo="Fotos na OS"
        texto="Permite anexar fotos da moto na OS. Nunca é obrigatório. (Chega numa próxima etapa.)"
        ligado={fotosAtivo}
      />

      <fieldset className="space-y-4 rounded-md border border-borda p-4">
        <legend className="px-1 font-medium text-papel">WhatsApp: aviso de moto pronta</legend>
        <div>
          <label className="rotulo" htmlFor="whatsapp_modelo_pronta">Mensagem (abre no WhatsApp pelo botão da OS)</label>
          <textarea id="whatsapp_modelo_pronta" name="whatsapp_modelo_pronta" rows={7} maxLength={1500} defaultValue={zap.modelo} className="campo" />
          <p className="mt-1 text-xs text-apagado">
            Campos que o sistema troca sozinho:{" "}
            {Object.entries(CAMPOS_MODELO).map(([k, v], i) => (
              <span key={k}>
                {i > 0 && ", "}
                <code className="text-papel">{`{${k}}`}</code> {v}
              </span>
            ))}
            . Use *texto* para negrito no WhatsApp.
          </p>
        </div>
        <div>
          <label className="rotulo" htmlFor="whatsapp_horario">Horário para retirar a moto</label>
          <input id="whatsapp_horario" name="whatsapp_horario" maxLength={200} defaultValue={zap.horario} className="campo" />
        </div>

        <div className="rounded-md bg-parede p-3 text-sm">
          <p className="font-medium text-papel">Envio 100% automático (API oficial da Meta)</p>
          <p className="mt-1 text-apagado">
            {zap.chavesNaCloudflare
              ? "As chaves do WhatsApp estão na Cloudflare. Ligue abaixo para usar."
              : "Ainda não configurado: faltam as chaves WHATSAPP_TOKEN e WHATSAPP_PHONE_ID na Cloudflare. Enquanto isso, o botão da OS abre o WhatsApp com a mensagem pronta (grátis)."}
          </p>
        </div>
        <Chave
          nome="whatsapp_api_ativo"
          titulo="Enviar sozinho pela API oficial"
          texto="Mostra o botão “Enviar sozinho” na OS. A Meta cobra por mensagem (aviso de serviço, poucos centavos)."
          ligado={zap.apiAtivo}
        />
        <Chave
          nome="whatsapp_api_auto_pronta"
          titulo="Avisar sozinho ao marcar a OS como pronta"
          texto="Assim que alguém muda a OS para Pronta, o cliente recebe o aviso sem ninguém clicar em mais nada."
          ligado={zap.autoPronta}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="rotulo" htmlFor="whatsapp_api_modelo">Nome do modelo aprovado na Meta</label>
            <input id="whatsapp_api_modelo" name="whatsapp_api_modelo" defaultValue={zap.modeloMeta} className="campo font-mono" />
          </div>
          <div>
            <label className="rotulo" htmlFor="whatsapp_api_idioma">Idioma do modelo</label>
            <input id="whatsapp_api_idioma" name="whatsapp_api_idioma" defaultValue={zap.idiomaMeta} className="campo font-mono" />
          </div>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={salvando} className="botao">
          {salvando ? "Salvando..." : "Salvar"}
        </button>
        {r.erro && <p className="text-sm text-ferrugem" role="alert">{r.erro}</p>}
        {r.ok && <p className="text-sm text-verde" role="status">{r.ok}</p>}
      </div>
    </form>
  );
}
