"use client";

import { useActionState } from "react";
import { salvarConfiguracoes, type Resultado } from "./actions";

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

export function FormularioConfiguracoes({ nomeOficina, checklistAtivo, fotosAtivo, dadosOficina, termosOS, itensChecklist, garantiaDias, revisaoMeses, bloquearEstoqueNegativo }: Props) {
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
