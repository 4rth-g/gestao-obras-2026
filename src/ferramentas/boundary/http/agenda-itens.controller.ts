import { REGISTRO_CUSTOS } from "../../control/contratos-agenda.ts";
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
  CONSULTA_DISPONIBILIDADE_PESSOAS,
  CONSULTA_OPERADORES_PESSOAS,
  REPOSITORIO_AGENDA_ITENS,
} from "../../control/contratos-agenda.ts";
import { consultarAgendaItens, type ServicosAgendaItens } from "../../control/manter-agenda.ts";
@Controller("api/ferramentas/obras/:obra/agenda")
export class AgendaItensController {
  private readonly s: ServicosAgendaItens;
  constructor(
    @Inject(REPOSITORIO_AGENDA_ITENS)
    repo: ServicosAgendaItens["repo"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO)
    obras: ServicosAgendaItens["obras"],
    @Inject(CONSULTA_PLANEJAMENTO)
    plano: ServicosAgendaItens["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA)
    referencias: ServicosAgendaItens["referencias"],
    @Inject(CONSULTA_DISPONIBILIDADE_PESSOAS)
    disponibilidade: ServicosAgendaItens["disponibilidade"],
    @Inject(CONSULTA_OPERADORES_PESSOAS)
    operadores: ServicosAgendaItens["operadores"],
    @Inject(REGISTRO_CUSTOS)
    custos: ServicosAgendaItens["custos"],
  ) {
    this.s = { repo, obras, plano, referencias, disponibilidade, operadores, custos };
  }
  @Get()
  async consultar(
    @Param("obra")
    obra: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
    @Query("itemId")
    itemId?: string,
  ) {
    if (itemId && !z.uuid().safeParse(itemId).success) throw new BadRequestException();
    const r = await consultarAgendaItens(this.s, u, obra, itemId);
    if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
    return r;
  }
}
