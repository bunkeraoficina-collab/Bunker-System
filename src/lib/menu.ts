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
        fase: 0,
        descricao: "Todas as OS por etapa, com o que está dentro e o que já saiu da oficina.",
      },
      {
        rotulo: "Ordens de serviço",
        href: "/os",
        icone: "wrench",
        fase: 0,
        descricao: "Orçamento, aprovação, execução e entrega da moto, com a Lista de OS.",
      },
      {
        rotulo: "Clientes",
        href: "/clientes",
        icone: "users",
        fase: 0,
        descricao: "Cadastro de clientes com telefone e WhatsApp.",
      },
      {
        rotulo: "Motos",
        href: "/motos",
        icone: "bike",
        fase: 0,
        descricao: "Placa, modelo, ano, km e dono de cada moto.",
      },
      {
        rotulo: "Peças e serviços",
        href: "/catalogo",
        icone: "package",
        fase: 0,
        descricao: "Peças com custo e preço de venda, e serviços com preço e tempo.",
      },
      {
        rotulo: "Caixa do dia",
        href: "/caixa",
        icone: "wallet",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Recebimento das OS em dinheiro, Pix, cartão ou misto, e fechamento do caixa.",
      },
      {
        rotulo: "Agenda",
        href: "/agenda",
        icone: "calendar",
        fase: 0,
        descricao: "Horários marcados, confirmação no WhatsApp e abertura da OS quando a moto chega.",
      },
      {
        rotulo: "Relacionamento",
        href: "/relacionamento",
        icone: "users",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Clientes sumidos, aniversariantes e devedores, com mensagem pronta no WhatsApp.",
      },
      {
        rotulo: "Lembretes",
        href: "/lembretes",
        icone: "bell",
        fase: 0,
        descricao: "Revisões vencendo, com a mensagem pronta para o WhatsApp.",
      },
    ],
  },
  {
    titulo: "Peças",
    itens: [
      {
        rotulo: "Balcão",
        href: "/balcao",
        icone: "cart",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Venda de peças sem OS, com baixa no estoque e recebimento no caixa.",
      },
      {
        rotulo: "Estoque",
        href: "/estoque",
        icone: "boxes",
        fase: 0,
        descricao: "Saldo de cada peça, alerta de mínimo, ajustes e histórico de entradas e saídas.",
      },
      {
        rotulo: "Inventário",
        href: "/estoque/inventario",
        icone: "list",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Contagem física com segunda conferência, relatório de divergências e ajuste pelo dono.",
      },
      {
        rotulo: "Compras",
        href: "/compras",
        icone: "truck",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Pedidos aos fornecedores: ao receber, entra no estoque e vira conta a pagar.",
      },
      {
        rotulo: "Fornecedores",
        href: "/fornecedores",
        icone: "factory",
        fase: 0,
        perfis: ["dono", "atendente"],
      },
      {
        rotulo: "Kits de revisão",
        href: "/kits",
        icone: "list",
        fase: 0,
        descricao: "Peças e serviços prontos por modelo, aplicados na OS com um clique.",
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
        fase: 0,
        perfis: ["dono"],
        descricao: "Tudo que entra e sai em um painel, no lugar da planilha do Excel.",
      },
      {
        rotulo: "Contas a pagar e receber",
        href: "/lancamentos",
        icone: "receipt",
        fase: 0,
        perfis: ["dono"],
        descricao: "Lançamentos com categoria e conta, vencimentos e lançamentos fixos.",
      },
      {
        rotulo: "Conciliação bancária",
        href: "/financeiro/conciliacao",
        icone: "receipt",
        fase: 0,
        perfis: ["dono"],
        descricao: "Extrato do banco (OFX ou CSV) contra os lançamentos: Pix, boleto e repasse do cartão, com as divergências antes de fechar o mês.",
      },
      {
        rotulo: "Recebíveis do cartão",
        href: "/financeiro/recebiveis",
        icone: "wallet",
        fase: 0,
        perfis: ["dono"],
        descricao: "Quanto cada operadora e bandeira ainda vai repassar, em que dia e com qual taxa.",
      },
      {
        rotulo: "Recibo avulso",
        href: "/recibo",
        icone: "receipt",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Recibo em PDF para quem pagou fora de uma OS.",
      },
      {
        rotulo: "Comissões",
        href: "/comissoes",
        icone: "percent",
        fase: 0,
        perfis: ["dono"],
        descricao: "Quanto cada mecânico fez no período e a comissão a pagar.",
      },
      {
        rotulo: "Relatórios e DRE",
        href: "/relatorios",
        icone: "chart",
        fase: 0,
        perfis: ["dono"],
        descricao: "DRE mês a mês, serviços e peças que mais saem, melhores clientes e avaliações.",
      },
      {
        rotulo: "Notas fiscais",
        href: "/fiscal",
        icone: "receipt",
        fase: 0,
        perfis: ["dono", "atendente"],
        descricao: "Notas das OS e do balcão. Emissão automática depois de falar com o contador.",
      },
    ],
  },
  {
    titulo: "Administração",
    itens: [
      { rotulo: "Usuários", href: "/usuarios", icone: "shield", fase: 0, perfis: ["dono"] },
      { rotulo: "Histórico", href: "/historico", icone: "history", fase: 0, perfis: ["dono"] },
      { rotulo: "Configurações", href: "/configuracoes", icone: "settings", fase: 0, perfis: ["dono"] },
      {
        rotulo: "Importar dados",
        href: "/configuracoes/importar",
        icone: "upload",
        fase: 0,
        perfis: ["dono"],
        descricao: "Traz o backup do OficinaSystem (ZIP com CSVs): adicionar ou sobrescrever, com prévia e desfazer.",
      },
      {
        rotulo: "Cópias de segurança",
        href: "/configuracoes/copias",
        icone: "shield",
        fase: 0,
        perfis: ["dono"],
        descricao: "Cópia automática diária fora do banco (Cloudflare R2), retenção, alerta de falha e quem baixou.",
      },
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
