import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  InternalServerErrorException,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  REPOSITORIO_RESERVAS_MATERIAL,
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
} from "../../control/contratos-reservas.ts";
import {
  reservarMaterial,
  cancelarReservaMaterial,
  consultarReservasMaterial,
  type ResultadoReservaMaterial,
  type ServicosReservasMaterial,
} from "../../control/manter-reservas.ts";
function responder(r: ResultadoReservaMaterial) {
  switch (r.tipo) {
    case "Sucesso":
      return r;
    case "CamposInvalidos":
    case "RegraNegocio":
      throw new BadRequestException(r);
    case "SemPermissao":
      throw new ForbiddenException(r);
    case "NaoEncontrada":
      throw new NotFoundException(r);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(r);
    default:
      throw new ConflictException(r);
  }
}
@Controller("api/materiais/obras/:obra/reservas")
export class ReservasMaterialController {
  private readonly s: ServicosReservasMaterial;
  constructor(
    @Inject(REPOSITORIO_RESERVAS_MATERIAL) repo: ServicosReservasMaterial["repo"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosReservasMaterial["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosReservasMaterial["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosReservasMaterial["referencias"],
  ) {
    this.s = { repo, obras, plano, referencias };
  }
  @Get("atividades") async atividades(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    const r = await consultarReservasMaterial(this.s, u, obra);
    if (r.tipo === "SemPermissao" || !r.podeOperar) throw new ForbiddenException();
    const plano = await this.s.plano.consultarPlano(u, obra);
    if (plano.tipo !== "PlanoDisponibilizado") throw new ForbiddenException();
    return plano.plano.atividades
      .filter((a) => !a.cancelada)
      .map((a) => ({ id: a.id, codigo: a.codigo, nome: a.nome }));
  }
  @Get() async listar(@Param("obra") obra: string, @UsuarioAtual() u: UsuarioAutenticado) {
    const r = await consultarReservasMaterial(this.s, u, obra);
    if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
    return r;
  }
  @Post() async reservar(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await reservarMaterial(this.s, u, obra, d));
  }
  @Post(":id/cancelamento") async cancelar(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await cancelarReservaMaterial(this.s, u, obra, id, d));
  }
}
