import { Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiTags, ApiBearerAuth } from "@nestjs/swagger";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  REPOSITORIO_HISTORICO,
  type RepositorioHistorico,
  type ServicosHistorico,
} from "../../control/repositorio-historico.ts";
import { consultarHistorico, listarObrasHistorico } from "../../control/consultar-historico.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento")
export class HistoricoController {
  constructor(
    @Inject(REPOSITORIO_HISTORICO) private readonly repositorio: RepositorioHistorico,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ServicosHistorico["obras"],
  ) {}
  @Get("historico/obras") async listar(@UsuarioAtual() u: UsuarioAutenticado) {
    return responder(
      await listarObrasHistorico({ repositorio: this.repositorio, obras: this.obras }, u),
    );
  }
  @Get("obras/:codigo/historico") async consultar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
    @Query() query: unknown,
  ) {
    return responder(
      await consultarHistorico(
        { repositorio: this.repositorio, obras: this.obras },
        u,
        obra,
        query,
      ),
    );
  }
}
