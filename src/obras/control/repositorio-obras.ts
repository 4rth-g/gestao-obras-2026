import type { DadosObra, ResumoObra } from "../entity/esquema-obra.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

/**
 * O que o control precisa do banco. A implementação com SQL fica em infra/;
 * nos testes, usa-se uma versão em memória. Assim o control não conhece o PostgreSQL.
 */
/** Token de injeção (NestJS) da implementação do repositório. */
export const REPOSITORIO_OBRAS = Symbol("RepositorioObras");

export interface RepositorioObras {
  existeAtivaComNome(nome: string): Promise<boolean>;
  cadastrar(dados: DadosObra, gestorId: string): Promise<string>;
  listar(usuario: UsuarioAutenticado): Promise<ResumoObra[]>;
}
