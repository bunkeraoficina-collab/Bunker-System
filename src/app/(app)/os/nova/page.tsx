import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Busca, termoBusca } from "@/components/busca";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { FormCliente } from "@/components/form-cliente";
import { FormMoto } from "@/components/form-moto";
import { listarMecanicos } from "@/lib/equipe";
import { hoje, placa } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Cliente, Moto } from "@/lib/tipos";
import { criarOS } from "../actions";

export const metadata: Metadata = { title: "Nova OS" };

export default async function NovaOS({ searchParams }: PageProps<"/os/nova">) {
  const usuario = await usuarioAtual();
  const { cliente: clienteId, moto: motoId, q } = await searchParams;
  const supabase = await criarClienteServidor();

  const voltar = (
    <Link href="/os" className="inline-flex items-center gap-1 text-sm text-apagado hover:text-papel">
      <ArrowLeft size={16} aria-hidden /> Ordens de serviço
    </Link>
  );

  // Passo 1: escolher ou cadastrar o cliente.
  if (typeof clienteId !== "string") {
    const termo = termoBusca(q);
    let resultados: (Pick<Cliente, "id" | "nome" | "telefone"> & { motos: Pick<Moto, "placa" | "modelo">[] })[] = [];
    if (termo) {
      const placaLimpa = termo.toUpperCase().replace(/[^A-Z0-9]/g, "");
      const { data: porPlaca } = placaLimpa
        ? await supabase.from("motos").select("cliente_id").ilike("placa", `%${placaLimpa}%`).limit(30)
        : { data: [] };
      const ids = (porPlaca ?? []).map((m) => m.cliente_id);
      const filtros = [`nome.ilike.%${termo}%`, `telefone.ilike.%${termo}%`];
      if (ids.length) filtros.push(`id.in.(${ids.join(",")})`);
      const { data } = await supabase
        .from("clientes")
        .select("id, nome, telefone, motos(placa, modelo)")
        .or(filtros.join(","))
        .eq("ativo", true)
        .order("nome")
        .limit(30);
      resultados = (data ?? []) as typeof resultados;
    }

    return (
      <div className="mx-auto max-w-3xl">
        {voltar}
        <h1 className="titulo-pagina mt-2">Nova OS</h1>
        <p className="mt-1 text-apagado">Primeiro, de quem é a moto?</p>

        <div className="mt-6 flex gap-3">
          <Busca valor={termo} placeholder="Buscar cliente por nome, telefone ou placa" />
        </div>
        {termo && (
          <ul className="mt-3 divide-y divide-borda overflow-hidden rounded-lg border border-borda bg-painel">
            {resultados.length === 0 && <li className="px-4 py-3 text-apagado">Ninguém encontrado. Cadastre abaixo.</li>}
            {resultados.map((c) => (
              <li key={c.id}>
                <Link href={`/os/nova?cliente=${c.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-parede">
                  <span className="font-medium text-papel">{c.nome}</span>
                  {c.telefone && <span className="font-mono text-sm text-apagado">{c.telefone}</span>}
                  <span className="ml-auto flex flex-wrap gap-1.5">
                    {c.motos.map((m) => (
                      <span key={m.placa} className="rounded bg-aco px-2 py-0.5 font-mono text-xs">{placa(m.placa)} · {m.modelo}</span>
                    ))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <h2 className="mb-3 mt-10 font-display text-xl font-bold uppercase tracking-wide text-papel">Cliente novo</h2>
        <FormCliente voltarPara="/os/nova" />
      </div>
    );
  }

  // Passo 2: escolher a moto e preencher a entrada.
  const [{ data: cliente }, { data: motos }, mecanicos] = await Promise.all([
    supabase.from("clientes").select("id, nome, telefone").eq("id", clienteId).maybeSingle(),
    supabase.from("motos").select("*").eq("cliente_id", clienteId).order("criado_em"),
    listarMecanicos(),
  ]);
  const listaMotos = (motos ?? []) as Moto[];
  const escolhida = typeof motoId === "string" ? motoId : listaMotos.length === 1 ? listaMotos[0].id : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      {voltar}
      <h1 className="titulo-pagina mt-2">Nova OS</h1>
      <p className="mt-1 text-apagado">
        Cliente: <span className="text-papel">{cliente?.nome}</span>{" "}
        <Link href="/os/nova" className="text-sm text-amarelo hover:underline">trocar</Link>
      </p>

      {listaMotos.length === 0 ? (
        <div className="cartao mt-6 p-5">
          <p className="mb-4 text-papel">Esse cliente ainda não tem moto. Cadastre a moto:</p>
          <FormMoto clienteId={clienteId} />
        </div>
      ) : (
        <>
          <FormAcao acao={criarOS} className="cartao mt-6 grid gap-4 p-5 sm:grid-cols-2" botao="Abrir OS" enviando="Abrindo...">
            <input type="hidden" name="cliente_id" value={clienteId} />
            <fieldset className="sm:col-span-2">
              <legend className="rotulo">Moto *</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {listaMotos.map((m) => (
                  <label key={m.id} className="flex cursor-pointer items-center gap-3 rounded-md border border-borda p-3 has-[:checked]:border-amarelo">
                    <input type="radio" name="moto_id" value={m.id} defaultChecked={m.id === escolhida} required className="accent-amarelo" />
                    <span className="rounded bg-amarelo px-2 py-0.5 font-mono font-bold text-fundo">{placa(m.placa)}</span>
                    <span className="text-sm">{[m.marca, m.modelo].filter(Boolean).join(" ")}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Campo rotulo="Km na entrada" name="km_entrada" inputMode="numeric" />
            <Campo rotulo="Previsão de entrega" name="previsao" type="date" min={hoje()} />
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="mecanico_id">Mecânico responsável</label>
              <select id="mecanico_id" name="mecanico_id" className="campo" defaultValue={usuario.perfil === "mecanico" ? usuario.id : ""}>
                <option value="">Definir depois</option>
                {mecanicos.map((m) => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </select>
            </div>
            <AreaTexto rotulo="Defeito relatado pelo cliente" name="defeito_relatado" className="sm:col-span-2" />
          </FormAcao>

          <details className="cartao mt-4">
            <summary className="cursor-pointer p-4 text-sm text-amarelo">+ Moto nova desse cliente</summary>
            <div className="border-t border-borda p-4">
              <FormMoto clienteId={clienteId} />
            </div>
          </details>
        </>
      )}
    </div>
  );
}
