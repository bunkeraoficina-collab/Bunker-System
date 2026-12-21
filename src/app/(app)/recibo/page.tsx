import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hojeISO } from "@/lib/dinheiro";
import { usuarioAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Recibo avulso" };

export default async function PaginaRecibo() {
  const u = await usuarioAtual();
  if (u.perfil === "mecanico") redirect("/");
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="titulo-pagina">Recibo avulso</h1>
      <p className="mt-1 text-apagado">Preencha e abra o recibo para imprimir ou salvar em PDF. Nada é gravado no sistema.</p>
      <form action="/imprimir/recibo" method="get" target="_blank" className="cartao mt-6 grid gap-4 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="pagador">Recebemos de *</label>
          <input id="pagador" name="pagador" required className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="valor">Valor (R$) *</label>
          <input id="valor" name="valor" inputMode="decimal" required className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="forma">Forma de pagamento</label>
          <input id="forma" name="forma" placeholder="Pix, dinheiro, cartão..." className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="cidade">Cidade</label>
          <input id="cidade" name="cidade" className="campo" />
        </div>
        <div>
          <label className="rotulo" htmlFor="data">Data</label>
          <input id="data" name="data" type="date" defaultValue={hojeISO()} className="campo" />
        </div>
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="referente">Referente a</label>
          <textarea id="referente" name="referente" rows={3} className="campo" />
        </div>
        <div className="sm:col-span-2"><button className="botao" type="submit">Abrir recibo</button></div>
      </form>
    </div>
  );
}
