import { Inject, Injectable } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  CONSULTA_PLANEJAMENTO,
  type ConsultaPlanejamento,
} from "../../control/fonte-planejamento.ts";
import {
  receberEventoFinanceiro,
  type ResultadoEventoFinanceiro,
} from "../../control/gerenciar-custos.ts";
import { REPOSITORIO_CUSTOS, type RepositorioCustos } from "../../control/repositorio-custos.ts";
import type { EventoFinanceiro } from "../../entity/esquema-custo.ts";

export interface RecebimentoEventoFinanceiro {
  receberEvento(
    usuario: UsuarioAutenticado,
    evento: EventoFinanceiro,
  ): Promise<ResultadoEventoFinanceiro>;
}

@Injectable()
export class IntegracaoOrcamentoService implements RecebimentoEventoFinanceiro {
  constructor(
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
    @Inject(REPOSITORIO_CUSTOS) private readonly custos: RepositorioCustos,
    @Inject(CONSULTA_PLANEJAMENTO) private readonly planejamento: ConsultaPlanejamento,
  ) {}

  receberEvento(
    usuario: UsuarioAutenticado,
    evento: EventoFinanceiro,
  ): Promise<ResultadoEventoFinanceiro> {
    return receberEventoFinanceiro(
      { obras: this.obras, custos: this.custos, planejamento: this.planejamento },
      usuario,
      evento,
    );
  }
}
