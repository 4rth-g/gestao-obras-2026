import { Module } from "@nestjs/common";
import { CONSULTA_INDICADOR_ORCAMENTO, RECEBIMENTO_EVENTO_FINANCEIRO } from "./api.ts";
import { CustosController } from "./boundary/http/custos.controller.ts";
import { IndicadorOrcamentoService } from "./boundary/http/indicador-orcamento.service.ts";
import { IntegracaoOrcamentoService } from "./boundary/http/integracao-orcamento.service.ts";
import { OrcamentoController } from "./boundary/http/orcamento.controller.ts";
import { PanoramaController } from "./boundary/http/panorama.controller.ts";
import { REPOSITORIO_CUSTOS } from "./control/repositorio-custos.ts";
import { REPOSITORIO_ORCAMENTO } from "./control/repositorio-orcamento.ts";
import { RepositorioCustosPrisma } from "./infra/repositorio-custos-prisma.ts";
import { RepositorioOrcamentoPrisma } from "./infra/repositorio-orcamento-prisma.ts";

@Module({
  controllers: [OrcamentoController, CustosController, PanoramaController],
  providers: [
    { provide: REPOSITORIO_ORCAMENTO, useClass: RepositorioOrcamentoPrisma },
    { provide: REPOSITORIO_CUSTOS, useClass: RepositorioCustosPrisma },
    IntegracaoOrcamentoService,
    { provide: RECEBIMENTO_EVENTO_FINANCEIRO, useExisting: IntegracaoOrcamentoService },
    IndicadorOrcamentoService,
    { provide: CONSULTA_INDICADOR_ORCAMENTO, useExisting: IndicadorOrcamentoService },
  ],
  exports: [RECEBIMENTO_EVENTO_FINANCEIRO, CONSULTA_INDICADOR_ORCAMENTO],
})
export class OrcamentoModule {}
