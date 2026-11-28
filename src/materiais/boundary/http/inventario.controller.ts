import { RECEBIMENTO_SAIDAS_MATERIAIS } from "../../control/inventario.ts";
import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Inject,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  ParseUUIDPipe,
} from "@nestjs/common";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  REPOSITORIO_INVENTARIO,
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
  consultarInventario,
  solicitarAjuste,
  decidirAjuste,
  definirMinimo,
  registrarSaidaInventario,
  type ServicosInventario,
} from "../../control/inventario.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (r.tipo === "Sucesso") return r;
  if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
  if (r.tipo.startsWith("Falha")) throw new InternalServerErrorException(r);
  if (r.tipo === "CamposInvalidos") throw new BadRequestException(r);
  throw new ConflictException(r);
}
@Controller("api/materiais/obras/:obra/inventario")
export class InventarioController {
  private readonly s: ServicosInventario;
  constructor(
    @Inject(RECEBIMENTO_SAIDAS_MATERIAIS) custos: ServicosInventario["custos"],
    @Inject(REPOSITORIO_INVENTARIO) repo: ServicosInventario["repo"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosInventario["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosInventario["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosInventario["referencias"],
  ) {
    this.s = { repo, obras, plano, referencias, custos };
  }
  @Get() async consultar(@Param("obra") obra: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return responder(await consultarInventario(this.s, u, obra));
  }
  @Post("ajustes") async solicitar(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await solicitarAjuste(this.s, u, obra, d));
  }
  @Post("ajustes/:id/decisao") async decidir(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await decidirAjuste(this.s, u, obra, id, d));
  }
  @Post("minimo") async minimo(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await definirMinimo(this.s, u, obra, d));
  }
  @Post("saidas") async sair(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    return responder(await registrarSaidaInventario(this.s, u, obra, d));
  }
}
