"use client";

import { useState, useTransition } from "react";
import { MessageCircle, Send } from "lucide-react";
import { enviarAvisoWhatsApp, registrarAvisoWhatsApp } from "@/app/(app)/os/actions";

type Props = {
  osId: string;
  /** Link wa.me já com a mensagem; null quando o telefone não serve. */
  link: string | null;
  erroTelefone?: string;
  telefone?: string;
  celular?: boolean;
  mensagem?: string;
  /** API oficial ligada e configurada: mostra o botão de envio sozinho. */
  api: boolean;
  destaque?: boolean;
};

/** Botões do aviso "moto pronta": abrir o WhatsApp com a mensagem pronta e, se ligado, mandar sozinho pela API. */
export function AvisoWhatsApp({ osId, link, erroTelefone, telefone, celular, mensagem, api, destaque }: Props) {
  const [pendente, iniciar] = useTransition();
  const [r, setR] = useState<{ ok?: string; erro?: string }>({});
  const dados = () => {
    const f = new FormData();
    f.set("id", osId);
    return f;
  };

  if (!link) {
    return (
      <p className="text-sm text-ferrugem" role="alert">
        Não dá para avisar no WhatsApp: {erroTelefone ?? "telefone inválido."}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className={destaque ? "botao" : "botao-secundario"}
          onClick={() =>
            iniciar(async () => {
              const res = await registrarAvisoWhatsApp({}, dados());
              setR(res.erro ? res : { ok: "WhatsApp aberto. Confira a mensagem e aperte enviar." });
            })
          }
        >
          <MessageCircle size={16} aria-hidden /> Avisar no WhatsApp
        </a>
        {api && (
          <button
            type="button"
            disabled={pendente}
            className={`botao-secundario ${pendente ? "opacity-60" : ""}`}
            onClick={() =>
              iniciar(async () => {
                setR(await enviarAvisoWhatsApp({}, dados()));
              })
            }
          >
            <Send size={16} aria-hidden /> {pendente ? "Enviando..." : "Enviar sozinho"}
          </button>
        )}
        {telefone && (
          <span className="font-mono text-xs text-apagado">
            {telefone}
            {celular === false && " · telefone fixo: só chega se tiver WhatsApp Business"}
          </span>
        )}
      </div>
      {mensagem && (
        <details className="text-sm">
          <summary className="cursor-pointer text-apagado hover:text-papel">Ver a mensagem</summary>
          <p className="mt-2 whitespace-pre-wrap rounded-md bg-parede p-3 text-texto">{mensagem}</p>
        </details>
      )}
      {r.erro && <p className="text-sm text-ferrugem" role="alert">{r.erro}</p>}
      {r.ok && <p className="text-sm text-verde" role="status">{r.ok}</p>}
    </div>
  );
}
