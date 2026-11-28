import { Injectable, Inject } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  REPOSITORIO_ALOCACOES,
  alocarPessoas,
  consultarAlocacoes,
  disponibilidadePessoa,
  type RepositorioAlocacoes,
  type ServicosAlocacao,
} from "../../control/alocar-pessoas.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
} from "../../control/fontes-alocacao.ts";
@Injectable()
export class AlocacoesService {
  private readonly s: ServicosAlocacao;
  constructor(
    @Inject(REPOSITORIO_ALOCACOES) repo: RepositorioAlocacoes,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosAlocacao["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosAlocacao["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosAlocacao["referencias"],
  ) {
    this.s = { repo, obras, plano, referencias };
  }
  listar(u: UsuarioAutenticado, obra: string) {
    return consultarAlocacoes(this.s, u, obra);
  }
  alocar(u: UsuarioAutenticado, obra: string, d: unknown) {
    return alocarPessoas(this.s, u, obra, d);
  }
  consultar(u: UsuarioAutenticado, obra: string, pessoaId: string, periodo: unknown) {
    return disponibilidadePessoa(this.s, u, obra, pessoaId, periodo);
  }
}
