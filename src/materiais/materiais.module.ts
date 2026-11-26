import { Module } from "@nestjs/common";
import { MateriaisController } from "./boundary/http/materiais.controller.ts";
import { PUBLICADOR_SAIDA_ORCAMENTO } from "./control/integracao-orcamento.ts";
import { REPOSITORIO_MATERIAIS } from "./control/repositorio-materiais.ts";
import { PublicadorSaidaOrcamentoLocal } from "./infra/publicador-saida-orcamento-local.ts";
import { RepositorioMateriaisPrisma } from "./infra/repositorio-materiais-prisma.ts";

@Module({
  controllers: [MateriaisController],
  providers: [
    { provide: REPOSITORIO_MATERIAIS, useClass: RepositorioMateriaisPrisma },
    { provide: PUBLICADOR_SAIDA_ORCAMENTO, useClass: PublicadorSaidaOrcamentoLocal },
  ],
})
export class MateriaisModule {}
