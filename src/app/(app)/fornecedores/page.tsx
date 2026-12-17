import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Fornecedor } from "@/lib/tipos";
import { linkWhatsApp } from "@/lib/whatsapp";
import { salvarFornecedor } from "./actions";

export const metadata: Metadata = { title: "Fornecedores" };

function Form({ f }: { f?: Fornecedor }) {
  const s = f?.id ?? "novo";
  return (
    <FormAcao acao={salvarFornecedor} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" limpar={!f} botao={f ? "Salvar" : "Cadastrar"}>
      {f && <input type="hidden" name="id" value={f.id} />}
      <Campo rotulo="Nome" name="nome" id={`n-${s}`} defaultValue={f?.nome} required />
      <Campo rotulo="CNPJ" name="cnpj" id={`c-${s}`} defaultValue={f?.cnpj ?? ""} />
      <Campo rotulo="Telefone / WhatsApp" name="telefone" id={`t-${s}`} defaultValue={f?.telefone ?? ""} inputMode="tel" />
      <Campo rotulo="E-mail" name="email" id={`e-${s}`} defaultValue={f?.email ?? ""} type="email" />
      <Campo rotulo="Contato (vendedor)" name="contato" id={`v-${s}`} defaultValue={f?.contato ?? ""} />
      {f && (
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-papel">
          <input type="checkbox" name="ativo" defaultChecked={f.ativo} className="size-4 accent-amarelo" /> Ativo
        </label>
      )}
      <AreaTexto rotulo="Observações" name="observacoes" id={`o-${s}`} defaultValue={f?.observacoes ?? ""} className="sm:col-span-full" />
    </FormAcao>
  );
}

export default async function PaginaFornecedores() {
  await usuarioAtual();
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("fornecedores").select("*").order("nome");
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Fornecedores</h1>
      <div className="mt-6 space-y-3">
        {((data ?? []) as Fornecedor[]).map((f) => {
          const zap = linkWhatsApp(f.telefone, "Olá! Aqui é da Bunker.");
          return (
            <details key={f.id} className="cartao">
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
                <span className={f.ativo ? "text-papel" : "text-apagado line-through"}>{f.nome}</span>
                <span className="text-sm text-apagado">{[f.contato, f.telefone].filter(Boolean).join(" · ")}</span>
                {zap && <a href={zap} target="_blank" rel="noreferrer" className="ml-auto text-apagado hover:text-verde" aria-label="WhatsApp"><MessageCircle size={16} /></a>}
              </summary>
              <div className="border-t border-borda p-4"><Form f={f} /></div>
            </details>
          );
        })}
      </div>
      <h2 className="mt-8 mb-3 font-display text-xl font-bold uppercase tracking-wide text-papel">Novo fornecedor</h2>
      <div className="cartao p-4"><Form /></div>
    </div>
  );
}
