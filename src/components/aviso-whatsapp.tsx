"use client";

import { useState, useTransition } from "react";
import { CheckCheck, LockOpen, MessageCircle, Send } from "lucide-react";
import { confirmarAvisoWhatsApp, enviarAvisoWhatsApp, liberarAvisoApi, registrarAvisoWhatsApp } from "@/app/(app)/os/actions";
import type { EstadoAviso } from "@/lib/regras";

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
  /** Estado do aviso no ciclo atual (desde que a moto ficou pronta desta vez). */
  estado: EstadoAviso;
  /** Dono pode liberar um novo envio quando a API ficou sem confirmação. */
  dono?: boolean;
};

/** Botões do aviso "moto pronta": abrir o WhatsApp com a mensagem pronta e, se ligado, mandar sozinho pela API. */
export function AvisoWhatsApp({ osId, link, erroTelefone, telefone, celular, mensagem, api, destaque, estado, dono }: Props) {
  const [abriu, setAbriu] = useState(false);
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
              setAbriu(true);
              setR(res.erro ? res : { ok: "WhatsApp aberto. Depois de apertar enviar lá, confirme aqui." });
            })
          }
        >
          <MessageCircle size={16} aria-hidden /> Avisar no WhatsApp
        </a>
        {(abriu || estado === "aberto") && (
          <button
            type="button"
            disabled={pendente}
            className="botao-secundario"
            onClick={() =>
              iniciar(async () => {
                setR(await confirmarAvisoWhatsApp({}, dados()));
                setAbriu(false);
              })
            }
          >
            <CheckCheck size={16} aria-hidden /> Já mandei a mensagem
          </button>
        )}
        {api && estado !== "incerto" && (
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
      {estado === "incerto" && (
        <p className="text-sm text-ferrugem" role="status">
          O envio pela API ficou sem confirmação: a mensagem pode ter saído ou não. Confira no WhatsApp Business antes de mandar de novo.
          {dono && (
            <button
              type="button"
              disabled={pendente}
              className="botao-secundario ml-2 inline-flex"
              onClick={() =>
                iniciar(async () => {
                  setR(await liberarAvisoApi({}, dados()));
                })
              }
            >
              <LockOpen size={16} aria-hidden /> Liberar novo envio
            </button>
          )}
        </p>
      )}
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
