import { Module } from "@nestjs/common";
import { OrcamentoController } from "./boundary/http/orcamento.controller.ts";
import { REPOSITORIO_ORCAMENTO } from "./control/repositorio-orcamento.ts";
import { RepositorioOrcamentoPrisma } from "./infra/repositorio-orcamento-prisma.ts";

@Module({
  controllers: [OrcamentoController],
  providers: [{ provide: REPOSITORIO_ORCAMENTO, useClass: RepositorioOrcamentoPrisma }],
})
export class OrcamentoModule {}
