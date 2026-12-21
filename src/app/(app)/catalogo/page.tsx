import type { Metadata } from "next";
import Link from "next/link";
import { Busca, termoBusca } from "@/components/busca";
import { Campo, FormAcao } from "@/components/form-acao";
import { moeda, numeroCampo } from "@/lib/formato";
import { usuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Produto, Servico } from "@/lib/tipos";
import { BotaoAcao } from "@/components/botao-acao";
import { importarCatalogoBase, reajustarPrecos, salvarProduto, salvarServico } from "./actions";

export const metadata: Metadata = { title: "Peças e serviços" };

function CamposProduto({ p, dono }: { p?: Produto; dono: boolean }) {
  const s = p?.id ?? "novo";
  return (
    <>
      {p && <input type="hidden" name="id" value={p.id} />}
      <Campo rotulo="Descrição *" name="descricao" id={`d-${s}`} required defaultValue={p?.descricao} className="sm:col-span-2" />
      <Campo rotulo="Código" name="codigo" id={`c-${s}`} defaultValue={p?.codigo ?? ""} />
      <Campo rotulo="Marca" name="marca" id={`m-${s}`} defaultValue={p?.marca ?? ""} />
      {dono && <Campo rotulo="Custo (R$)" name="custo" id={`cu-${s}`} inputMode="decimal" defaultValue={numeroCampo(p?.custo)} />}
      <Campo rotulo="Preço na OS (R$)" name="preco_venda" id={`pv-${s}`} inputMode="decimal" defaultValue={numeroCampo(p?.preco_venda)} />
      <Campo rotulo="Preço no balcão (R$)" name="preco_balcao" id={`pb-${s}`} inputMode="decimal" placeholder="igual ao da OS" defaultValue={numeroCampo(p?.preco_balcao)} />
      <Campo rotulo="Localização (prateleira)" name="localizacao" id={`lo-${s}`} defaultValue={p?.localizacao ?? ""} />
      <Campo rotulo="Códigos similares" name="codigos_similares" id={`cs-${s}`} defaultValue={p?.codigos_similares ?? ""} />
      <Campo rotulo="Serve nas motos" name="aplicacao_motos" id={`ap-${s}`} placeholder="CG 160, Fan 160..." defaultValue={p?.aplicacao_motos ?? ""} className="sm:col-span-2" />
      <Campo rotulo="Estoque" name="estoque_atual" id={`e-${s}`} inputMode="decimal" defaultValue={numeroCampo(p?.estoque_atual)} />
      <input type="hidden" name="estoque_anterior" value={numeroCampo(p?.estoque_atual) || "0"} />
      <Campo rotulo="Estoque mínimo" name="estoque_minimo" id={`em-${s}`} inputMode="decimal" defaultValue={numeroCampo(p?.estoque_minimo)} />
      {p && (
        <label className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={p.ativo} className="size-4 accent-amarelo" /> Ativa
        </label>
      )}
    </>
  );
}

function CamposServico({ s }: { s?: Servico }) {
  const k = s?.id ?? "novo";
  return (
    <>
      {s && <input type="hidden" name="id" value={s.id} />}
      <Campo rotulo="Descrição *" name="descricao" id={`sd-${k}`} required defaultValue={s?.descricao} className="sm:col-span-2" />
      <Campo rotulo="Preço (R$)" name="preco" id={`sp-${k}`} inputMode="decimal" defaultValue={numeroCampo(s?.preco)} />
      <Campo rotulo="Tempo estimado (min)" name="tempo_estimado_min" id={`st-${k}`} inputMode="numeric" defaultValue={s?.tempo_estimado_min ?? ""} />
      <Campo rotulo="Vida útil (km)" name="vida_util_km" id={`sk-${k}`} inputMode="numeric" defaultValue={s?.vida_util_km ?? ""} />
      <Campo rotulo="Vida útil (meses)" name="vida_util_meses" id={`sm-${k}`} inputMode="numeric" defaultValue={s?.vida_util_meses ?? ""} />
      <Campo rotulo="Modelo de moto" name="modelo_moto" id={`sx-${k}`} defaultValue={s?.modelo_moto ?? ""} />
      <label className="flex items-center gap-2 self-end pb-3 text-sm">
        <input type="checkbox" name="terceiro" defaultChecked={s?.terceiro ?? false} className="size-4 accent-amarelo" /> Serviço de terceiro
      </label>
      {s && (
        <label className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={s.ativo} className="size-4 accent-amarelo" /> Ativo
        </label>
      )}
    </>
  );
}

export default async function PaginaCatalogo({ searchParams }: PageProps<"/catalogo">) {
  const usuario = await usuarioAtual();
  const dono = usuario.perfil === "dono";
  const { tipo: t, q } = await searchParams;
  const tipo = t === "servicos" ? "servicos" : "pecas";
  const termo = termoBusca(q);
  const supabase = await criarClienteServidor();

  let produtos: Produto[] = [];
  let servicos: Servico[] = [];
  if (tipo === "pecas") {
    let c = supabase.from("produtos").select("*").order("ativo", { ascending: false }).order("descricao").limit(300);
    if (termo) c = c.or(`descricao.ilike.%${termo}%,codigo.ilike.%${termo}%,marca.ilike.%${termo}%,codigos_similares.ilike.%${termo}%,aplicacao_motos.ilike.%${termo}%,localizacao.ilike.%${termo}%`);
    produtos = ((await c).data ?? []) as Produto[];
  } else {
    let c = supabase.from("servicos").select("*").order("ativo", { ascending: false }).order("descricao").limit(300);
    if (termo) c = c.ilike("descricao", `%${termo}%`);
    servicos = ((await c).data ?? []) as Servico[];
  }

  const aba = (v: string, r: string) => (
    <Link
      href={`/catalogo?tipo=${v}`}
      className={`rounded-md px-4 py-2 text-sm font-semibold ${tipo === v ? "bg-amarelo text-fundo" : "bg-parede text-texto hover:text-papel"}`}
    >
      {r}
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="titulo-pagina">Peças e serviços</h1>
      <div className="mt-4 flex gap-2">
        {aba("pecas", "Peças")}
        {aba("servicos", "Serviços")}
      </div>

      <details className="cartao mt-6">
        <summary className="cursor-pointer p-4 font-medium text-amarelo">
          + {tipo === "pecas" ? "Cadastrar peça" : "Cadastrar serviço"}
        </summary>
        <div className="border-t border-borda p-4">
          {tipo === "pecas" ? (
            <FormAcao acao={salvarProduto} className="grid gap-3 sm:grid-cols-4" botao="Cadastrar peça" limpar>
              <CamposProduto dono={dono} />
            </FormAcao>
          ) : (
            <FormAcao acao={salvarServico} className="grid gap-3 sm:grid-cols-4" botao="Cadastrar serviço" limpar>
              <CamposServico />
            </FormAcao>
          )}
        </div>
      </details>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        {usuario.perfil !== "mecanico" && (
          <BotaoAcao acao={importarCatalogoBase} campos={{}} className="botao-secundario">
            Adicionar peças e serviços comuns de moto
          </BotaoAcao>
        )}
        {dono && tipo === "pecas" && (
          <FormAcao acao={reajustarPrecos} botao="Reajustar" enviando="Reajustando..." botaoClasse="botao-secundario" className="flex items-end gap-2">
            <Campo rotulo="Reajustar todos os preços em (%)" name="percentual" inputMode="decimal" placeholder="ex.: 8" />
            {/* Um id por abertura da página: clicar duas vezes não aplica o reajuste duas vezes. */}
            <input type="hidden" name="operacao" value={crypto.randomUUID()} />
          </FormAcao>
        )}
      </div>

      <div className="mt-6 flex gap-3">
        <Busca valor={termo} placeholder={tipo === "pecas" ? "Buscar peça por nome, código ou marca" : "Buscar serviço"} ocultos={{ tipo }} />
      </div>

      <div className="mt-4 space-y-2">
        {tipo === "pecas" && produtos.length === 0 && <p className="cartao p-6 text-apagado">Nenhuma peça encontrada.</p>}
        {tipo === "servicos" && servicos.length === 0 && <p className="cartao p-6 text-apagado">Nenhum serviço encontrado.</p>}

        {produtos.map((p) => (
          <details key={p.id} className={`cartao ${p.ativo ? "" : "opacity-60"}`}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3">
              {p.codigo && <span className="font-mono text-xs text-apagado">{p.codigo}</span>}
              <span className="text-papel">{p.descricao}</span>
              {p.marca && <span className="text-sm text-apagado">{p.marca}</span>}
              {p.localizacao && <span className="rounded bg-parede px-1.5 text-xs text-apagado">{p.localizacao}</span>}
              <span
                className={`ml-auto font-mono text-xs ${Number(p.estoque_atual) <= Number(p.estoque_minimo) ? "text-ferrugem" : "text-apagado"}`}
                title="Estoque"
              >
                {numeroCampo(p.estoque_atual) || 0} un
              </span>
              <span className="font-mono text-papel">{moeda(p.preco_venda)}</span>
            </summary>
            <div className="border-t border-borda p-4">
              <FormAcao acao={salvarProduto} className="grid gap-3 sm:grid-cols-4" botaoClasse="botao-secundario">
                <CamposProduto p={p} dono={dono} />
              </FormAcao>
            </div>
          </details>
        ))}

        {servicos.map((s) => (
          <details key={s.id} className={`cartao ${s.ativo ? "" : "opacity-60"}`}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3">
              <span className="text-papel">{s.descricao}</span>
              {s.tempo_estimado_min != null && <span className="font-mono text-xs text-apagado">{s.tempo_estimado_min} min</span>}
              {s.terceiro && <span className="rounded bg-parede px-1.5 text-xs text-apagado">terceiro</span>}
              <span className="ml-auto font-mono text-papel">{moeda(s.preco)}</span>
            </summary>
            <div className="border-t border-borda p-4">
              <FormAcao acao={salvarServico} className="grid gap-3 sm:grid-cols-4" botaoClasse="botao-secundario">
                <CamposServico s={s} />
              </FormAcao>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
