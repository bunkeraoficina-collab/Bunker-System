export type Perfil = "dono" | "atendente" | "mecanico";

export const NOMES_PERFIL: Record<Perfil, string> = {
  dono: "Dono",
  atendente: "Atendente",
  mecanico: "Mecânico",
};

export type Usuario = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  comissao_percentual: number;
  ativo: boolean;
  criado_em: string;
};

export type Alteracao = {
  id: number;
  tabela: string;
  registro_id: string | null;
  acao: "criou" | "alterou" | "apagou";
  campos_alterados: string[] | null;
  dados_antes: Record<string, unknown> | null;
  dados_depois: Record<string, unknown> | null;
  usuario_nome: string | null;
  criado_em: string;
};
