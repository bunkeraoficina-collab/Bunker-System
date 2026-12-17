"use client";

import { Fragment, useState, useTransition } from "react";
import type { Resultado } from "@/lib/tipos";

type Props = {
  acao: (anterior: Resultado, form: FormData) => Promise<Resultado>;
  children: React.ReactNode;
  className?: string;
  botao?: string;
  enviando?: string;
  /** Limpa os campos depois de salvar com sucesso (para formulários de "novo"). */
  limpar?: boolean;
  botaoClasse?: string;
};

/** Formulário ligado a uma Server Action, com botão e mensagem de resultado. */
export function FormAcao({
  acao,
  children,
  className,
  botao = "Salvar",
  enviando = "Salvando...",
  limpar,
  botaoClasse = "botao",
}: Props) {
  const [r, setR] = useState<Resultado>({});
  const [pendente, iniciar] = useTransition();
  // Muda a cada "novo" salvo com sucesso: recria os campos, inclusive os controlados.
  const [rodada, setRodada] = useState(0);

  // Envio manual (sem o reset automático do React), para não apagar o que foi digitado quando dá erro.
  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const dados = new FormData(formulario);
    iniciar(async () => {
      let res: Resultado;
      try {
        res = await acao(r, dados);
      } catch {
        setR({
          erro: navigator.onLine
            ? "Não deu para salvar. Tente de novo."
            : "Sem internet. Para abrir OS, use o botão \"Nova OS\" no canto da tela: ela fica guardada e é enviada depois.",
        });
        return;
      }
      setR(res ?? {});
      if (res?.ok && limpar) {
        formulario.reset();
        setRodada((n) => n + 1);
      }
    });
  }

  return (
    <form onSubmit={enviar} className={className}>
      <Fragment key={rodada}>{children}</Fragment>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-full">
        <button type="submit" disabled={pendente} className={botaoClasse}>
          {pendente ? enviando : botao}
        </button>
        {r.erro && <p className="text-sm text-ferrugem" role="alert">{r.erro}</p>}
        {r.ok && <p className="text-sm text-verde" role="status">{r.ok}</p>}
      </div>
    </form>
  );
}

export function Campo({
  rotulo,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { rotulo: string }) {
  return (
    <div className={className}>
      <label className="rotulo" htmlFor={props.id ?? props.name}>{rotulo}</label>
      <input id={props.id ?? props.name} className="campo" {...props} />
    </div>
  );
}

export function AreaTexto({
  rotulo,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { rotulo: string }) {
  return (
    <div className={className}>
      <label className="rotulo" htmlFor={props.id ?? props.name}>{rotulo}</label>
      <textarea id={props.id ?? props.name} rows={3} className="campo" {...props} />
    </div>
  );
}
