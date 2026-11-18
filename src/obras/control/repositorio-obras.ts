import type { DadosObra, Obra } from "../entity/esquema-obra.ts";

/**
 * O que o control precisa do banco. A implementação com SQL fica em infra/;
 * nos testes, usa-se uma versão em memória. Assim o control não conhece o PostgreSQL.
 */
export interface RepositorioObras {
  existeAtivaComNome(nome: string): Promise<boolean>;
  cadastrar(dados: DadosObra): Promise<string>;
  listar(): Promise<Obra[]>;
}
