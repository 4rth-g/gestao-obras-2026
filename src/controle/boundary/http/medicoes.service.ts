import { Inject, Injectable, Optional } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  consultarMedicoes,
  solicitarMedicao,
  prepararEvidenciaMedicao,
  obterEvidenciaMedicao,
} from "../../control/solicitar-medicao.ts";
import {
  REPOSITORIO_MEDICOES,
  CONSULTA_PEDIDOS_MEDICAO,
  type ServicosMedicao,
  type RepositorioMedicoes,
  type ConsultaPedidosMedicao,
} from "../../control/contratos-medicao.ts";
import { ARQUIVOS_EVIDENCIA, type ArquivosEvidencia } from "../../control/contratos-ocorrencia.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
} from "../../control/fonte-planejamento.ts";
@Injectable()
export class MedicoesService {
  private readonly s: ServicosMedicao;
  constructor(
    @Inject(REPOSITORIO_MEDICOES) repo: RepositorioMedicoes,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosMedicao["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosMedicao["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosMedicao["referencias"],
    @Inject(ARQUIVOS_EVIDENCIA) arquivos: ArquivosEvidencia,
    @Optional() @Inject(CONSULTA_PEDIDOS_MEDICAO) pedidos?: ConsultaPedidosMedicao,
  ) {
    this.s = { repo, obras, plano, referencias, arquivos, pedidos };
  }
  listar(u: UsuarioAutenticado, obra: string) {
    return consultarMedicoes(this.s, u, obra);
  }
  solicitar(u: UsuarioAutenticado, obra: string, d: unknown) {
    return solicitarMedicao(this.s, u, obra, d);
  }
  preparar(
    u: UsuarioAutenticado,
    obra: string,
    preparacao: string,
    chave: string,
    bytes: Uint8Array,
    mime: string,
  ) {
    return prepararEvidenciaMedicao(this.s, u, obra, preparacao, chave, bytes, mime);
  }
  obter(u: UsuarioAutenticado, obra: string, id: string) {
    return obterEvidenciaMedicao(this.s, u, obra, id);
  }
}
