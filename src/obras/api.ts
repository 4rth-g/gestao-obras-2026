// O que o módulo Obras oferece aos outros módulos. Outros módulos importam SÓ este arquivo.
// Acrescente aqui funções de control (ex.: "obraEstaAtiva") quando outro módulo precisar.

export { TIPOS_OBRA, type Obra, type TipoObra } from "./entity/esquema-obra.ts";

export {
  CONSULTA_OBRAS_PLANEJAMENTO,
  SITUACOES_OBRA,
  PAPEIS_OBRA,
  type ConsultaObrasPlanejamento,
  type ContextoObraPlanejamento,
  type SituacaoObra,
  type PapelObra,
} from "./control/contexto-planejamento.ts";

export type {
  ConsultaResponsaveisPlanejamento,
  ResponsavelPlanejamento,
} from "./control/contexto-planejamento.ts";
