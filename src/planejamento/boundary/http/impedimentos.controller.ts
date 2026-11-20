import { Controller, Get, Inject, Optional, Param } from "@nestjs/common";
import { ApiTags, ApiBearerAuth } from "@nestjs/swagger";
import { randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  REPOSITORIO_INTEGRACAO,
  FONTES_DISPONIBILIDADE_PLANEJAMENTO,
  type RepositorioIntegracao,
  type FonteDisponibilidade,
  type ServicosIntegracao,
} from "../../control/contratos-integracao.ts";
import { consultarImpedimentos } from "../../control/consultar-impedimentos.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento/obras/:codigo/impedimentos")
export class ImpedimentosController {
  constructor(
    @Inject(REPOSITORIO_INTEGRACAO) private readonly repositorio: RepositorioIntegracao,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ServicosIntegracao["obras"],
    @Optional()
    @Inject(FONTES_DISPONIBILIDADE_PLANEJAMENTO)
    private readonly fontes: readonly FonteDisponibilidade[] = [],
  ) {}
  @Get() async consultar(@UsuarioAtual() u: UsuarioAutenticado, @Param("codigo") obra: string) {
    return responder(
      await consultarImpedimentos(
        {
          repositorio: this.repositorio,
          obras: this.obras,
          gerarId: randomUUID,
          agora: () => new Date().toISOString(),
          imprimir: () => {
            throw new Error("Consulta não processa eventos.");
          },
        },
        u,
        obra,
        this.fontes,
      ),
    );
  }
}
