"use client";

import { useState, useTransition } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { contaPadrao, FORMAS, LISTA_FORMAS } from "@/lib/dinheiro";
import { moeda } from "@/lib/formato";
import type { Conta, FormaPagamento } from "@/lib/tipos";
import { finalizarVenda, type Pagamento } from "./actions";

type ProdutoPDV = { id: string; descricao: string; codigo: string | null; preco_venda: number; preco_balcao?: number | null; estoque_atual: number };
type Linha = { produto: ProdutoPDV; quantidade: number; valor: number };

const lerNumero = (s: string) => {
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const campo = (n: number) => n.toFixed(2).replace(".", ",");

/** Ponto de venda do balcão: busca a peça, monta o carrinho e recebe em uma ou mais formas. */
export function PDV({ produtos, contas, clientes }: { produtos: ProdutoPDV[]; contas: Conta[]; clientes: { id: string; nome: string }[] }) {
  const [busca, setBusca] = useState("");
  const [carrinho, setCarrinho] = useState<Linha[]>([]);
  const [desconto, setDesconto] = useState("");
  const [cliente, setCliente] = useState("");
  const [pags, setPags] = useState<{ forma: FormaPagamento; valor: string }[]>([{ forma: "pix", valor: "" }]);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  const [pendente, iniciar] = useTransition();

  const termo = busca.trim().toLowerCase();
  const achados = termo.length >= 2 ? produtos.filter((p) => p.descricao.toLowerCase().includes(termo) || (p.codigo ?? "").toLowerCase().includes(termo)).slice(0, 8) : [];
  const bruto = carrinho.reduce((s, l) => s + l.quantidade * l.valor, 0);
  const total = Math.max(bruto - lerNumero(desconto), 0);
  const pago = pags.reduce((s, p) => s + lerNumero(p.valor), 0);
  const falta = Math.round((total - pago) * 100) / 100;

  function adicionar(p: ProdutoPDV) {
    setCarrinho((c) => {
      const i = c.findIndex((l) => l.produto.id === p.id);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, quantidade: l.quantidade + 1 } : l));
      return [...c, { produto: p, quantidade: 1, valor: Number(p.preco_balcao ?? p.preco_venda) }];
    });
    setBusca("");
    setMsg({});
  }

  function concluir() {
    const pagamentos: Pagamento[] = pags
      .map((p) => ({ forma: p.forma, valor: lerNumero(p.valor), conta_id: contaPadrao(contas, p.forma) ?? null }))
      .filter((p) => p.valor > 0);
    // Uma forma só e valor em branco: paga o total nela.
    if (pagamentos.length === 0 && pags.length === 1) pagamentos.push({ forma: pags[0].forma, valor: total, conta_id: contaPadrao(contas, pags[0].forma) ?? null });
    iniciar(async () => {
      const r = await finalizarVenda(
        carrinho.map((l) => ({ produto_id: l.produto.id, quantidade: l.quantidade, valor_unitario: l.valor })),
        pagamentos,
        cliente || null,
        lerNumero(desconto),
      );
      setMsg(r);
      if (r.ok) {
        setCarrinho([]);
        setDesconto("");
        setCliente("");
        setPags([{ forma: "pix", valor: "" }]);
      }
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div>
        <label className="rotulo" htmlFor="busca-pdv">Buscar peça (nome ou código)</label>
        <input id="busca-pdv" className="campo" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus autoComplete="off" />
        {achados.length > 0 && (
          <ul className="cartao mt-1 divide-y divide-borda">
            {achados.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => adicionar(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-parede">
                  <span className="text-papel">{p.descricao}</span>
                  {p.codigo && <span className="font-mono text-xs text-apagado">{p.codigo}</span>}
                  <span className={`text-xs ${Number(p.estoque_atual) <= 0 ? "text-ferrugem" : "text-apagado"}`}>estoque {String(Number(p.estoque_atual)).replace(".", ",")}</span>
                  <span className="ml-auto font-mono">{moeda(p.preco_balcao ?? p.preco_venda)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <ul className="cartao mt-4 divide-y divide-borda">
          {carrinho.length === 0 && <li className="p-4 text-sm text-apagado">Carrinho vazio.</li>}
          {carrinho.map((l, i) => (
            <li key={l.produto.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-40 flex-1 text-papel">{l.produto.descricao}</span>
              <span className="flex items-center gap-1">
                <button type="button" aria-label="Menos" className="rounded bg-parede p-1" onClick={() => setCarrinho((c) => c.map((x, j) => (j === i ? { ...x, quantidade: Math.max(1, x.quantidade - 1) } : x)))}><Minus size={14} /></button>
                <span className="w-8 text-center font-mono">{l.quantidade}</span>
                <button type="button" aria-label="Mais" className="rounded bg-parede p-1" onClick={() => setCarrinho((c) => c.map((x, j) => (j === i ? { ...x, quantidade: x.quantidade + 1 } : x)))}><Plus size={14} /></button>
              </span>
              <input aria-label="Preço unitário" className="campo w-24 py-1 text-right font-mono" defaultValue={campo(l.valor)} onBlur={(e) => setCarrinho((c) => c.map((x, j) => (j === i ? { ...x, valor: lerNumero(e.target.value) } : x)))} />
              <span className="w-24 text-right font-mono">{moeda(l.quantidade * l.valor)}</span>
              <button type="button" aria-label="Tirar" className="rounded p-1 text-apagado hover:text-ferrugem" onClick={() => setCarrinho((c) => c.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      </div>

      <aside className="cartao h-fit space-y-3 p-4">
        <div>
          <label className="rotulo" htmlFor="cliente-pdv">Cliente (opcional)</label>
          <select id="cliente-pdv" className="campo" value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Consumidor</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div className="flex justify-between font-mono text-sm"><span className="font-sans text-apagado">Subtotal</span><span>{moeda(bruto)}</span></div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <label htmlFor="desc-pdv" className="text-apagado">Desconto (R$)</label>
          <input id="desc-pdv" className="campo w-28 py-1 text-right font-mono" inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
        </div>
        <div className="flex justify-between font-mono text-xl"><span className="font-sans font-semibold text-papel">Total</span><span className="text-amarelo">{moeda(total)}</span></div>

        <p className="rotulo pt-2">Pagamento</p>
        {pags.map((p, i) => (
          <div key={i} className="flex gap-2">
            <select aria-label="Forma" className="campo py-1" value={p.forma} onChange={(e) => setPags((ps) => ps.map((x, j) => (j === i ? { ...x, forma: e.target.value as FormaPagamento } : x)))}>
              {LISTA_FORMAS.filter((f) => f !== "boleto").map((f) => <option key={f} value={f}>{FORMAS[f]}</option>)}
            </select>
            <input aria-label="Valor" className="campo w-28 py-1 text-right font-mono" inputMode="decimal" placeholder={pags.length === 1 ? campo(total) : "0,00"} value={p.valor} onChange={(e) => setPags((ps) => ps.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
          </div>
        ))}
        <button type="button" className="text-xs text-amarelo" onClick={() => setPags((ps) => [...ps, { forma: "dinheiro", valor: falta > 0 ? campo(falta) : "" }])}>+ outra forma (pagamento misto)</button>
        {pags.length > 1 && falta !== 0 && <p className={`text-xs ${falta > 0 ? "text-ferrugem" : "text-amarelo"}`}>{falta > 0 ? `Falta ${moeda(falta)}` : `Troco ${moeda(-falta)}`}</p>}

        <button type="button" className="botao w-full" disabled={pendente || carrinho.length === 0} onClick={concluir}>
          {pendente ? "Fechando..." : "Concluir venda"}
        </button>
        {msg.erro && <p className="text-sm text-ferrugem" role="alert">{msg.erro}</p>}
        {msg.ok && <p className="text-sm text-verde" role="status">{msg.ok}</p>}
      </aside>
    </div>
  );
}
