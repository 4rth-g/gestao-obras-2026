import type {
  DadosCadastroObra,
  DadosProfissionalTecnico,
  DadosProprietario,
  PanoramaObra,
  ProfissionalTecnico,
  Proprietario,
  ResumoObra,
} from "../entity/esquema-obra.ts";
import type { Obra } from "../entity/obra.ts";
import type { PapelObra } from "../entity/papel-obra.ts";
import type { VinculoObra } from "../entity/vinculo-obra.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

/** Token de injeção (NestJS) da implementação do repositório. */
export const REPOSITORIO_OBRAS = Symbol("RepositorioObras");

/** Linha do histórico da obra (RF-OBR-40), gravada na mesma transação da alteração. */
export type OperacaoHistorico = {
  autorId: string;
  operacao: string;
  atributos?: Record<string, string | null>;
};

/** Operação já gravada, com data e hora (T-OBR-6). */
export type RegistroHistorico = OperacaoHistorico & { id: string; instante: string };

/** Alteração de vínculos do UC-OBR-06: vincular, revogar ou designar o gestor responsável. */
export type AlteracaoVinculos =
  | { vincular: { usuarioId: string; papel: PapelObra } }
  | { revogar: string } // id do vínculo
  | { designarGestor: string }; // id do usuário

/**
 * O que o control precisa do banco (ObraRepositorio da figura 13 da P2). A implementação com
 * SQL fica em infra/; nos testes, usa-se uma versão em memória.
 */
/** ObraRepositorio das figuras 13 e 20 da P2. */
export interface RepositorioObras {
  /** Nome igual ao de outra obra não encerrada, sem diferenciar maiúsculas e acentos (RF-OBR-04). */
  existeAtivaComNome(nome: string, excetoCodigo?: string): Promise<boolean>;
  /** Revalida o nome atomicamente; undefined se outra obra ativa já o utiliza. */
  cadastrar(dados: DadosCadastroObra, gestorId: string): Promise<string | undefined>;
  listar(usuario: UsuarioAutenticado): Promise<ResumoObra[]>;
  obterPanorama(codigo: string): Promise<PanoramaObra | undefined>;
  /** Histórico da obra, do mais recente para o mais antigo (RF-OBR-42). */
  listarHistorico(codigo: string): Promise<RegistroHistorico[]>;
  obterParaAtualizacao(codigo: string): Promise<Obra | undefined>;
  /** Papéis dos vínculos ativos do usuário na obra. */
  papeisDoUsuario(codigo: string, usuarioId: string): Promise<PapelObra[]>;
  /**
   * Grava a obra e a operação no histórico; devolve false se a versão mudou (RF-OBR-20).
   * A Transacao das figuras 13 e 20 fica aqui dentro: obra e histórico no mesmo commit (RF-OBR-40).
   */
  salvar(obra: Obra, operacao: OperacaoHistorico): Promise<boolean>;
  /** Revalida o nome atomicamente. NomeEmUso em disputa; false se a versão mudou. */
  salvarDadosGerais(
    codigo: string,
    versao: number,
    dados: DadosCadastroObra,
    operacoes: OperacaoHistorico[],
  ): Promise<boolean | "NomeEmUso">;
  /** Vínculos vigentes (não revogados) da obra. */
  listarVinculos(codigo: string): Promise<VinculoObra[]>;
  /** Aplica a alteração, avança a versão e grava o histórico; false se a versão mudou. */
  alterarVinculos(
    codigo: string,
    versao: number,
    alteracao: AlteracaoVinculos,
    operacao: OperacaoHistorico,
  ): Promise<boolean>;
  /** Profissionais técnicos por parte do nome ou do número de registro (RF-OBR-09). */
  buscarProfissionais(texto: string): Promise<ProfissionalTecnico[]>;
  obterProfissional(id: string): Promise<ProfissionalTecnico | undefined>;
  /** Devolve o id, ou undefined se a combinação conselho, UF e registro já existe (RF-OBR-10). */
  cadastrarProfissional(dados: DadosProfissionalTecnico): Promise<string | undefined>;
  /** Proprietário pelo documento completo, só dígitos (RF-OBR-07). */
  buscarProprietario(documento: string): Promise<Proprietario | undefined>;
  obterProprietario(id: string): Promise<Proprietario | undefined>;
  /** Devolve o id, ou undefined se o documento já está cadastrado (RF-OBR-08). */
  cadastrarProprietario(dados: DadosProprietario): Promise<string | undefined>;
}
