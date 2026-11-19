import { Module } from "@nestjs/common";
import { ObrasController } from "./boundary/http/obras.controller.ts";
import { REPOSITORIO_OBRAS } from "./control/repositorio-obras.ts";
import { RepositorioObrasPrisma } from "./infra/repositorio-obras-prisma.ts";

/** Módulo NestJS de Obras e Projetos: liga a fronteira HTTP ao repositório Prisma. */
@Module({
  controllers: [ObrasController],
  providers: [{ provide: REPOSITORIO_OBRAS, useClass: RepositorioObrasPrisma }],
})
export class ObrasModule {}
