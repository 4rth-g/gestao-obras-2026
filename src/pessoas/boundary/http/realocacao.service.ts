import { Injectable, Inject } from "@nestjs/common";
import {
  receberRealocacao,
  consultarRealocacoes,
  atenderRealocacao,
  REPOSITORIO_REALOCACAO,
  type ServicosRealocacao,
  type RepositorioRealocacao,
} from "../../control/manter-realocacao.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
} from "../../control/fontes-alocacao.ts";
import type { RecebimentoOcorrenciasPessoas } from "../../control/recebimento-ocorrencias.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
@Injectable()
export class RealocacaoService implements RecebimentoOcorrenciasPessoas {
  private readonly s: ServicosRealocacao;
  constructor(
    @Inject(REPOSITORIO_REALOCACAO) repo: RepositorioRealocacao,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosRealocacao["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosRealocacao["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosRealocacao["referencias"],
  ) {
    this.s = { repo, obras, plano, referencias };
  }
  async receber(
    u: UsuarioAutenticado,
    e: unknown,
  ): Promise<{ tipo: "SolicitacaoRecebida"; id: string }> {
    const r = await receberRealocacao(this.s, u, e);
    if (r.tipo !== "SolicitacaoRecebida")
      throw new Error("Ocorrência recusada por Pessoas", { cause: r });
    return r;
  }
  listar(u: UsuarioAutenticado, obra: string) {
    return consultarRealocacoes(this.s, u, obra);
  }
  atender(u: UsuarioAutenticado, obra: string, id: string) {
    return atenderRealocacao(this.s, u, obra, id);
  }
}
