import { Inject, Injectable } from "@nestjs/common";
import {
  obterIndicadorFinanceiroObra,
  type IndicadorFinanceiroObra,
} from "../../control/consultar-panorama.ts";
import { REPOSITORIO_CUSTOS, type RepositorioCustos } from "../../control/repositorio-custos.ts";
import {
  REPOSITORIO_ORCAMENTO,
  type RepositorioOrcamento,
} from "../../control/repositorio-orcamento.ts";

export interface ConsultaIndicadorOrcamento {
  obterIndicadorFinanceiro(obraCodigo: string): Promise<IndicadorFinanceiroObra>;
}

@Injectable()
export class IndicadorOrcamentoService implements ConsultaIndicadorOrcamento {
  constructor(
    @Inject(REPOSITORIO_ORCAMENTO) private readonly orcamentos: RepositorioOrcamento,
    @Inject(REPOSITORIO_CUSTOS) private readonly custos: RepositorioCustos,
  ) {}

  obterIndicadorFinanceiro(obraCodigo: string): Promise<IndicadorFinanceiroObra> {
    return obterIndicadorFinanceiroObra(
      { orcamentos: this.orcamentos, custos: this.custos },
      obraCodigo,
    );
  }
}
