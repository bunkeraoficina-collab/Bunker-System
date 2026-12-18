"use client";

import { useState, useTransition } from "react";
import { buscarDadosDaPlaca } from "@/app/(app)/motos/placa-actions";

/** Botão ao lado da placa: preenche marca, modelo, ano e cor (os campos continuam editáveis). */
export function BuscarPlaca({ sufixo }: { sufixo: string }) {
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();

  function buscar() {
    const campo = (nome: string) => document.getElementById(`${nome}-${sufixo}`) as HTMLInputElement | null;
    iniciar(async () => {
      let r;
      try {
        r = await buscarDadosDaPlaca(campo("placa")?.value ?? "");
      } catch {
        setAviso({
          ok: false,
          texto: navigator.onLine ? "Não deu para buscar. Preencha à mão." : "Sem internet. Preencha à mão.",
        });
        return;
      }
      if (!r.ok) {
        setAviso({ ok: false, texto: r.mensagem });
        return;
      }
      const { marca, modelo, ano, cor } = r.dados;
      const preencher = (nome: string, valor: string | number | null) => {
        const el = campo(nome);
        if (el && valor !== null && valor !== "") el.value = String(valor);
      };
      preencher("marca", marca);
      preencher("modelo", modelo);
      preencher("ano", ano);
      preencher("cor", cor);
      setAviso({
        ok: true,
        texto: r.origem === "cadastro" ? "Dados da moto já cadastrada. Confira." : "Dados preenchidos pela placa. Confira antes de salvar.",
      });
    });
  }

  return (
    <div className="flex flex-col justify-end gap-1">
      <button type="button" onClick={buscar} disabled={pendente} className="botao-secundario">
        {pendente ? "Buscando..." : "Buscar pela placa"}
      </button>
      {aviso && (
        <p className={`text-xs ${aviso.ok ? "text-verde" : "text-ferrugem"}`} role="status">
          {aviso.texto}
        </p>
      )}
    </div>
  );
}
