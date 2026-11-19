/** Perfis de acesso globais da ERS (seção de atores). Papéis por obra ficam nos vínculos de Obras. */
export const PERFIS_ACESSO = ["administrador", "gestor", "padrao"] as const;
export type PerfilAcesso = (typeof PERFIS_ACESSO)[number];

/** Usuário autenticado pelo Keycloak, como a API e os casos de uso o enxergam. */
export type UsuarioAutenticado = {
  readonly id: string;
  readonly nome: string;
  readonly email: string | null;
  readonly perfis: readonly PerfilAcesso[];
};
