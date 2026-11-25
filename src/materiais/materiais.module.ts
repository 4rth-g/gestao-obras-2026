import { Module } from "@nestjs/common";
import { MateriaisController } from "./boundary/http/materiais.controller.ts";
import { REPOSITORIO_MATERIAIS } from "./control/repositorio-materiais.ts";
import { RepositorioMateriaisPrisma } from "./infra/repositorio-materiais-prisma.ts";

@Module({
  controllers: [MateriaisController],
  providers: [{ provide: REPOSITORIO_MATERIAIS, useClass: RepositorioMateriaisPrisma }],
})
export class MateriaisModule {}
