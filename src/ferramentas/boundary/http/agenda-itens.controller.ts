import { movimentarItem, bloquearItem } from "../../control/movimentar-item.ts";
import { REGISTRO_CUSTOS } from "../../control/contratos-agenda.ts";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  InternalServerErrorException,
  Param,
  Post,
  ParseUUIDPipe,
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
import {
  registrarAgendaItem,
  consultarAgendaItens,
  type ResultadoAgendaItem,
  type ServicosAgendaItens,
} from "../../control/manter-agenda.ts";
function responder(r: ResultadoAgendaItem) {
  switch (r.tipo) {
    case "Sucesso":
      return r;
    case "SemPermissao":
      throw new ForbiddenException(r);
    case "CamposInvalidos":
    case "ItemInvalido":
    case "AtividadeInvalida":
    case "OperadorIndisponivel":
    case "QualificacoesAusentes":
      throw new BadRequestException(r);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(r);
    default:
      throw new ConflictException(r);
  }
}
@Controller("api/ferramentas/obras/:obra/agenda")
export class AgendaItensController {
  private readonly s: ServicosAgendaItens;
  constructor(
    @Inject(REPOSITORIO_AGENDA_ITENS) repo: ServicosAgendaItens["repo"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosAgendaItens["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosAgendaItens["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosAgendaItens["referencias"],
    @Inject(CONSULTA_DISPONIBILIDADE_PESSOAS)
    disponibilidade: ServicosAgendaItens["disponibilidade"],
    @Inject(CONSULTA_OPERADORES_PESSOAS) operadores: ServicosAgendaItens["operadores"],
    @Inject(REGISTRO_CUSTOS) custos: ServicosAgendaItens["custos"],
  ) {
    this.s = { repo, obras, plano, referencias, disponibilidade, operadores, custos };
  }
  @Get() async consultar(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query("itemId") itemId?: string,
  ) {
    if (itemId && !z.uuid().safeParse(itemId).success) throw new BadRequestException();
    const r = await consultarAgendaItens(this.s, u, obra, itemId);
    if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
    return r;
  }
  @Post("reservas") async reservar(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await registrarAgendaItem(this.s, u, obra, "Reserva", d));
  }
  @Post("alocacoes") async alocar(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await registrarAgendaItem(this.s, u, obra, "Alocação", d));
  }
  @Post("bloqueios") async bloquear(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await bloquearItem(this.s, u, obra, d));
  }
  @Post(":id/retirada") async retirar(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await movimentarItem(this.s, u, obra, id, "Retirada", d));
  }
  @Post(":id/devolucao") async devolver(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await movimentarItem(this.s, u, obra, id, "Devolução", d));
  }
  @Post(":id/encerramento-bloqueio") async desbloquear(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await movimentarItem(this.s, u, obra, id, "Encerramento de bloqueio", d));
  }
}
