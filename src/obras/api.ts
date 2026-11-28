// O que o módulo Obras oferece aos outros módulos. Outros módulos importam SÓ este arquivo.
// Acrescente aqui funções de control (ex.: "obraEstaAtiva") quando outro módulo precisar.

export { TIPOS_OBRA, type ResumoObra as Obra, type TipoObra } from "./entity/esquema-obra.ts";

export {
  CONSULTA_OBRAS_PLANEJAMENTO,
  PAPEIS_OBRA,
  SITUACOES_OBRA,
  type ConsultaObrasPlanejamento,
  type ContextoObraPlanejamento,
  type PapelObra,
  type SituacaoObra,
} from "./control/contexto-planejamento.ts";

export type {
  ConsultaResponsaveisPlanejamento,
  ResponsavelPlanejamento,
} from "./control/contexto-planejamento.ts";

export { situacaoEncerrada } from "./entity/situacao-obra.ts";

// Diretório de usuários (Keycloak), para a consulta de identidade em servidor/identidade.module.ts.
export { DIRETORIO_USUARIOS, type DiretorioUsuarios } from "./control/diretorio-usuarios.ts";
