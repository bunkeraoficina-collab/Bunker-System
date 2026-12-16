"use client";

import { useActionState } from "react";
import { salvarConfiguracoes, type Resultado } from "./actions";

type Props = {
  nomeOficina: string;
  checklistAtivo: boolean;
  fotosAtivo: boolean;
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

export function FormularioConfiguracoes({ nomeOficina, checklistAtivo, fotosAtivo }: Props) {
  const [r, acao, salvando] = useActionState<Resultado, FormData>(salvarConfiguracoes, {});

  return (
    <form action={acao} className="cartao space-y-5 p-5">
      <div className="max-w-sm">
        <label className="rotulo" htmlFor="nome_oficina">Nome da oficina</label>
        <input id="nome_oficina" name="nome_oficina" defaultValue={nomeOficina} required className="campo" />
      </div>

      <Chave
        nome="checklist_entrada_ativo"
        titulo="Checklist de entrada na OS"
        texto="Ao abrir uma OS, mostra campos para marcar km, combustível, avarias e itens deixados na moto. Opcional: deixe desligado se não usam."
        ligado={checklistAtivo}
      />
      <Chave
        nome="fotos_os_ativo"
        titulo="Fotos na OS"
        texto="Permite anexar fotos da moto na OS. Nunca é obrigatório."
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
