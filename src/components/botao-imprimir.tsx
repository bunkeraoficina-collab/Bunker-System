"use client";

import { Printer } from "lucide-react";

/** Abre a janela de impressão do navegador (dá para escolher "Salvar como PDF"). */
export function BotaoImprimir({ texto = "Imprimir / salvar PDF", className = "botao-secundario" }: { texto?: string; className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={`${className} print:hidden`}>
      <Printer size={16} aria-hidden /> {texto}
    </button>
  );
}
