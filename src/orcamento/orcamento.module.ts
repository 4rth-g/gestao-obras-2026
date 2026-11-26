import { Module } from "@nestjs/common";
import { OrcamentoController } from "./boundary/http/orcamento.controller.ts";
import { REPOSITORIO_ORCAMENTO } from "./control/repositorio-orcamento.ts";
import { RepositorioOrcamentoPrisma } from "./infra/repositorio-orcamento-prisma.ts";
import { RECEBIMENTO_EVENTO_FINANCEIRO } from "./api.ts";
import { CustosController } from "./boundary/http/custos.controller.ts";
import { IntegracaoOrcamentoService } from "./boundary/http/integracao-orcamento.service.ts";
import { REPOSITORIO_CUSTOS } from "./control/repositorio-custos.ts";
import { RepositorioCustosPrisma } from "./infra/repositorio-custos-prisma.ts";

@Module({
  controllers: [OrcamentoController, CustosController],
  providers: [
    { provide: REPOSITORIO_ORCAMENTO, useClass: RepositorioOrcamentoPrisma },
    { provide: REPOSITORIO_CUSTOS, useClass: RepositorioCustosPrisma },
    IntegracaoOrcamentoService,
    { provide: RECEBIMENTO_EVENTO_FINANCEIRO, useExisting: IntegracaoOrcamentoService },
  ],
  exports: [RECEBIMENTO_EVENTO_FINANCEIRO],
})
export class OrcamentoModule {}
