import { Module } from "@nestjs/common";
import { ItensMaquinarioController } from "./boundary/http/itens-maquinario.controller.ts";
import { REPOSITORIO_ITENS_MAQUINARIO } from "./control/repositorio-itens-maquinario.ts";
import { REPOSITORIO_ALTERACAO_ITENS } from "./control/repositorio-alteracao-itens.ts";
import { CONSULTA_ITENS_MAQUINARIO } from "./control/repositorio-listagem-itens.ts";
import { RepositorioItensMaquinarioPrisma } from "./infra/repositorio-itens-maquinario-prisma.ts";
import { ConsultaItensMaquinarioPrisma } from "./infra/consulta-itens-maquinario-prisma.ts";
import { REPOSITORIO_QUALIFICACOES } from "./control/repositorio-qualificacoes.ts";
import { RepositorioQualificacoesPrisma } from "./infra/repositorio-qualificacoes-prisma.ts";
import { ReservasMaquinarioController } from "./boundary/http/reservas-maquinario.controller.ts";
import { REPOSITORIO_AGENDA } from "./control/repositorio-agenda.ts";
import { RepositorioAgendaPrisma } from "./infra/repositorio-agenda-prisma.ts";
import { AlocacoesMaquinarioController } from "./boundary/http/alocacoes-maquinario.controller.ts";

@Module({
  controllers: [
    ItensMaquinarioController,
    ReservasMaquinarioController,
    AlocacoesMaquinarioController,
  ],
  providers: [
    RepositorioItensMaquinarioPrisma,

    {
      provide: REPOSITORIO_ITENS_MAQUINARIO,
      useExisting: RepositorioItensMaquinarioPrisma,
    },
    {
      // UC-FER-01 / RF-FER-01 — Alteração.
      provide: REPOSITORIO_ALTERACAO_ITENS,
      useExisting: RepositorioItensMaquinarioPrisma,
    },
    {
      // UC-FER-01 / T-FER-1 — Listagem.
      provide: CONSULTA_ITENS_MAQUINARIO,
      useClass: ConsultaItensMaquinarioPrisma,
    },
    {
      // UC-FER-01 / RF-FER-02 — Qualificações.
      provide: REPOSITORIO_QUALIFICACOES,
      useClass: RepositorioQualificacoesPrisma,
    },
    {
      // UC-FER-02 a UC-FER-06 — Persistência compartilhada.
      provide: REPOSITORIO_AGENDA,
      useClass: RepositorioAgendaPrisma,
    },
  ],
})
export class FerramentasModule {}
