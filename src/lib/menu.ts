import type { Perfil } from "@/lib/tipos";

export type ItemMenu = {
  rotulo: string;
  href: string;
  icone: string;
  /** Fase do planejamento em que a tela fica pronta. 0 = já disponível. */
  fase: number;
  perfis?: Perfil[];
  descricao?: string;
};

export type GrupoMenu = { titulo?: string; itens: ItemMenu[] };

export const MENU: GrupoMenu[] = [
  {
    itens: [{ rotulo: "Início", href: "/", icone: "home", fase: 0 }],
  },
  {
    titulo: "Oficina",
    itens: [
      {
        rotulo: "Quadro da oficina",
        href: "/quadro",
        icone: "kanban",
        fase: 1,
        descricao: "Todas as OS por etapa, com o que está dentro e o que já saiu da oficina.",
      },
      {
        rotulo: "Ordens de serviço",
        href: "/os",
        icone: "wrench",
        fase: 1,
        descricao: "Orçamento, aprovação, execução e entrega da moto, com a Lista de OS.",
      },
      {
        rotulo: "Clientes",
        href: "/clientes",
        icone: "users",
        fase: 1,
        descricao: "Cadastro de clientes com telefone e WhatsApp.",
      },
      {
        rotulo: "Motos",
        href: "/motos",
        icone: "bike",
        fase: 1,
        descricao: "Placa, modelo, ano, km e dono de cada moto.",
      },
      {
        rotulo: "Peças e serviços",
        href: "/catalogo",
        icone: "package",
        fase: 1,
        descricao: "Peças com custo e preço de venda, e serviços com preço e tempo.",
      },
      {
        rotulo: "Caixa do dia",
        href: "/caixa",
        icone: "wallet",
        fase: 1,
        perfis: ["dono", "atendente"],
        descricao: "Recebimento das OS em dinheiro, Pix, cartão ou misto, e fechamento do caixa.",
      },
    ],
  },
  {
    titulo: "Dinheiro",
    itens: [
      {
        rotulo: "Dashboard financeiro",
        href: "/financeiro",
        icone: "chart",
        fase: 2,
        perfis: ["dono"],
        descricao: "Tudo que entra e sai em um painel, no lugar da planilha do Excel.",
      },
      {
        rotulo: "Contas a pagar e receber",
        href: "/lancamentos",
        icone: "receipt",
        fase: 2,
        perfis: ["dono"],
        descricao: "Lançamentos com categoria e conta, vencimentos e lançamentos fixos.",
      },
    ],
  },
  {
    titulo: "Administração",
    itens: [
      { rotulo: "Usuários", href: "/usuarios", icone: "shield", fase: 0, perfis: ["dono"] },
      { rotulo: "Histórico", href: "/historico", icone: "history", fase: 0, perfis: ["dono"] },
      { rotulo: "Configurações", href: "/configuracoes", icone: "settings", fase: 0, perfis: ["dono"] },
    ],
  },
];

export function itensVisiveis(perfil: Perfil): GrupoMenu[] {
  return MENU.map((g) => ({
    ...g,
    itens: g.itens.filter((i) => !i.perfis || i.perfis.includes(perfil)),
  })).filter((g) => g.itens.length > 0);
}

export function itemPorHref(href: string): ItemMenu | undefined {
  return MENU.flatMap((g) => g.itens).find((i) => i.href === href);
}
