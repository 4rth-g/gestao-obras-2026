import type { DadosObra, ResumoObra } from "../entity/esquema-obra.ts";
import type { Obra } from "../entity/obra.ts";
import type { PapelObra } from "../entity/papel-obra.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

/** Token de injeção (NestJS) da implementação do repositório. */
export const REPOSITORIO_OBRAS = Symbol("RepositorioObras");

/** Linha do histórico da obra (RF-OBR-40), gravada na mesma transação da alteração. */
export type OperacaoHistorico = {
  autorId: string;
  operacao: string;
  atributos?: Record<string, string | null>;
};

/**
 * O que o control precisa do banco (ObraRepositorio da figura 13 da P2). A implementação com
 * SQL fica em infra/; nos testes, usa-se uma versão em memória.
 */
export interface RepositorioObras {
  existeAtivaComNome(nome: string): Promise<boolean>;
  cadastrar(dados: DadosObra, gestorId: string): Promise<string>;
  listar(usuario: UsuarioAutenticado): Promise<ResumoObra[]>;
  obterParaAtualizacao(codigo: string): Promise<Obra | undefined>;
  /** Papéis dos vínculos ativos do usuário na obra. */
  papeisDoUsuario(codigo: string, usuarioId: string): Promise<PapelObra[]>;
  /** Grava a obra e a operação no histórico; devolve false se a versão mudou (RF-OBR-20). */
  salvar(obra: Obra, operacao: OperacaoHistorico): Promise<boolean>;
}
