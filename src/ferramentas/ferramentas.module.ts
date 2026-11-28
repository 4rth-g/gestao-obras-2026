import { DisponibilidadeMaquinarioPrisma } from "./infra/disponibilidade-maquinario-prisma.ts";
import {
  FONTE_DISPONIBILIDADE_MAQUINARIO,
  REPOSITORIO_DISPONIBILIDADE_MAQUINARIO,
  fonteDisponibilidadeMaquinario,
  type RepositorioDisponibilidadeMaquinario,
} from "./control/fonte-disponibilidade.ts";
import { TRANSACAO_ITENS } from "./control/consulta-locacao.ts";
import { TransacaoItensPrisma } from "./infra/transacao-itens-prisma.ts";
import { AgendaItensController } from "./boundary/http/agenda-itens.controller.ts";
import { ObrasAgendaController } from "./boundary/http/obras-agenda.controller.ts";
import { RepositorioAgendaPrisma } from "./infra/repositorio-agenda-prisma.ts";
import { REPOSITORIO_AGENDA_ITENS } from "./control/contratos-agenda.ts";
import { Module } from "@nestjs/common";
import { ItensMaquinarioController } from "./boundary/http/itens-maquinario.controller.ts";

import { REPOSITORIO_ITENS_MAQUINARIO } from "./control/repositorio-itens-maquinario.ts";
import { REPOSITORIO_ALTERACAO_ITENS } from "./control/repositorio-alteracao-itens.ts";
import { CONSULTA_ITENS_MAQUINARIO } from "./control/repositorio-listagem-itens.ts";

import { RepositorioItensMaquinarioPrisma } from "./infra/repositorio-itens-maquinario-prisma.ts";
import { ConsultaItensMaquinarioPrisma } from "./infra/consulta-itens-maquinario-prisma.ts";

import { REPOSITORIO_QUALIFICACOES } from "./control/repositorio-qualificacoes.ts";
import { RepositorioQualificacoesPrisma } from "./infra/repositorio-qualificacoes-prisma.ts";

@Module({
  exports: [FONTE_DISPONIBILIDADE_MAQUINARIO],
  controllers: [ItensMaquinarioController, AgendaItensController, ObrasAgendaController],
  providers: [
    { provide: REPOSITORIO_DISPONIBILIDADE_MAQUINARIO, useClass: DisponibilidadeMaquinarioPrisma },
    {
      provide: FONTE_DISPONIBILIDADE_MAQUINARIO,
      inject: [REPOSITORIO_DISPONIBILIDADE_MAQUINARIO],
      useFactory: (repo: RepositorioDisponibilidadeMaquinario) =>
        fonteDisponibilidadeMaquinario(repo),
    },
    { provide: TRANSACAO_ITENS, useClass: TransacaoItensPrisma },
    { provide: REPOSITORIO_AGENDA_ITENS, useClass: RepositorioAgendaPrisma },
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
  ],
})
export class FerramentasModule {}
