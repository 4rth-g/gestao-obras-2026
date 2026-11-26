import { Module } from "@nestjs/common";
import { FornecedoresController } from "./boundary/http/fornecedores.controller.ts";
import { REPOSITORIO_FORNECEDORES } from "./control/repositorio-fornecedores.ts";
import { RepositorioFornecedoresPrisma } from "./infra/repositorio-fornecedores-prisma.ts";

/** Módulo NestJS de Compras e Fornecedores. */
@Module({
  controllers: [FornecedoresController],
  providers: [{ provide: REPOSITORIO_FORNECEDORES, useClass: RepositorioFornecedoresPrisma }],
})
export class ComprasModule {}
