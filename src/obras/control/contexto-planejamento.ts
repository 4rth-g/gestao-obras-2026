import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { PapelObra } from "../entity/papel-obra.ts";
import type { SituacaoObra } from "../entity/situacao-obra.ts";

// Papéis e situações são regras da ERS e ficam em entity/; aqui só são repassados ao Planejamento.
export { PAPEIS_OBRA, type PapelObra } from "../entity/papel-obra.ts";
export { SITUACOES_OBRA, type SituacaoObra } from "../entity/situacao-obra.ts";

/** Contrato de leitura da fonte oficial de Obra, identidade e vínculos (RI-05). */
export type ContextoObraPlanejamento = Readonly<{
  codigo: string;
  nome: string;
  inicioPrevisto: string;
  terminoPrevisto: string;
  /** Os outros módulos recusam lançamentos em obra Concluída ou Cancelada (RF-OBR-27). */
  situacao: SituacaoObra;
  usuario: Readonly<{ id: string; ativo: boolean; administrador: boolean; gestor: boolean }>;
  papeis: readonly PapelObra[];
}>;

export interface ConsultaObrasPlanejamento {
  /** Com bloquear=true, mantém situação, datas, conta e vínculos sob bloqueio até o commit. */
  consultarContexto(
    codigo: string,
    usuario: UsuarioAutenticado,
    bloquear: boolean,
  ): Promise<ContextoObraPlanejamento | undefined>;
  listarContextos(usuario: UsuarioAutenticado): Promise<readonly ContextoObraPlanejamento[]>;
  /**
   * Só leitura, para Compras e Ferramentas: nas tabelas de permissões da ERS, o perfil Gestor
   * consulta pedidos, itens e agenda de qualquer obra, mesmo sem vínculo. Sem vínculo, o
   * contexto vem sem papéis, e o módulo consumidor recusa as operações de escrita.
   */
  consultarContextoCompras?(
    codigo: string,
    usuario: UsuarioAutenticado,
    bloquear: boolean,
  ): Promise<ContextoObraPlanejamento | undefined>;
  listarContextosCompras?(
    usuario: UsuarioAutenticado,
  ): Promise<readonly ContextoObraPlanejamento[]>;
}

export const CONSULTA_OBRAS_PLANEJAMENTO = Symbol("ConsultaObrasPlanejamento");

/** Identidade é o sub do Keycloak; nomes não são inventados ou duplicados no Planejamento. */
export type ResponsavelPlanejamento = Readonly<{ id: string; papeis: readonly PapelObra[] }>;
export interface ConsultaResponsaveisPlanejamento {
  listarResponsaveis(
    codigo: string,
    bloquear: boolean,
  ): Promise<readonly ResponsavelPlanejamento[]>;
}
