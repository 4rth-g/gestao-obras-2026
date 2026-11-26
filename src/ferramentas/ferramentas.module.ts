import { Module } from "@nestjs/common";
import { ItensMaquinarioController } from "./boundary/http/itens-maquinario.controller.ts";
import { CONSULTA_ITENS_MAQUINARIO } from "./control/repositorio-listagem-itens.ts";
import { REPOSITORIO_ITENS_MAQUINARIO } from "./control/repositorio-itens-maquinario.ts";
import { ConsultaItensMaquinarioPrisma } from "./infra/consulta-itens-maquinario-prisma.ts";
import { RepositorioItensMaquinarioPrisma } from "./infra/repositorio-itens-maquinario-prisma.ts";

@Module({
  controllers: [ItensMaquinarioController],
  providers: [
    {
      provide: REPOSITORIO_ITENS_MAQUINARIO,
      useClass: RepositorioItensMaquinarioPrisma,
    },
    {
      // UC-FER-01 / T-FER-1 — Consulta da listagem.
      provide: CONSULTA_ITENS_MAQUINARIO,
      useClass: ConsultaItensMaquinarioPrisma,
    },
  ],
})
export class FerramentasModule {}
