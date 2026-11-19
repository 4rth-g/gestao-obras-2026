import { Global, Module } from "@nestjs/common";
import { ArmazenamentoService } from "./armazenamento.service.ts";
import { PrismaService } from "./prisma.service.ts";

/** Serviços técnicos compartilhados, disponíveis para os módulos sem precisar importar. */
@Global()
@Module({
  providers: [PrismaService, ArmazenamentoService],
  exports: [PrismaService, ArmazenamentoService],
})
export class InfraestruturaModule {}
