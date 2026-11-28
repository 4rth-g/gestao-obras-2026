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
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  aprovarPedido,
  emitirPedido,
  podeConsultarPedido,
  podeOperarPedido,
  type ResultadoPedido,
  type ServicosPedidos,
} from "../../control/manter-pedidos.ts";
import { registrarRecebimento } from "../../control/registrar-recebimento.ts";
import {
  ENTRADA_RECEBIMENTO_COMPRAS,
  type EntradaRecebimentoCompras,
} from "../../control/contratos-pedidos.ts";
import {
  CATALOGO_COMPRAS,
  CONSULTA_OBRAS_PLANEJAMENTO,
  REGISTRO_CUSTOS,
  REPOSITORIO_PEDIDOS,
} from "../../control/contratos-pedidos.ts";
export function responderPedido(r: ResultadoPedido) {
  switch (r.tipo) {
    case "Sucesso":
      return r;
    case "CamposInvalidos":
    case "RegraNegocio":
      throw new BadRequestException(r);
    case "SemPermissao":
      throw new ForbiddenException(r);
    case "NaoEncontrado":
      throw new NotFoundException(r);
    case "ObraEncerrada":
    case "Conflito":
      throw new ConflictException(r);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(r);
  }
}
@ApiTags("compras")
@ApiBearerAuth()
@Controller("api/obras/:obra/compras/pedidos")
export class PedidosController {
  private readonly s: ServicosPedidos;
  constructor(
    @Inject(REPOSITORIO_PEDIDOS) repo: ServicosPedidos["repo"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosPedidos["obras"],
    @Inject(CATALOGO_COMPRAS) catalogo: ServicosPedidos["catalogo"],
    @Inject(REGISTRO_CUSTOS) custos: ServicosPedidos["custos"],
    @Inject(ENTRADA_RECEBIMENTO_COMPRAS) private readonly estoque: EntradaRecebimentoCompras,
  ) {
    this.s = { repo, obras, catalogo, custos };
  }
  @Get()
  async listar(@Param("obra") obra: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.s.repo.transacionar(async () => {
      const c = await (this.s.obras.consultarContextoCompras?.(obra, u, true) ??
        this.s.obras.consultarContexto(obra, u, true));
      if (!c || !podeConsultarPedido(c)) throw new ForbiddenException();
      return {
        pedidos: await this.s.repo.listar(obra),
        podeOperar: podeOperarPedido(c) && c.situacao !== "Concluída" && c.situacao !== "Cancelada",
      };
    });
  }
  @Post()
  async emitir(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() entrada: unknown,
  ) {
    return responderPedido(await emitirPedido(this.s, u, obra, entrada));
  }
  @Post(":id/aprovacao")
  async aprovar(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() entrada: unknown,
  ) {
    return responderPedido(await aprovarPedido(this.s, u, obra, id, entrada));
  }
  @Post(":id/recebimentos")
  async receber(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() entrada: unknown,
  ) {
    return responderPedido(
      await registrarRecebimento({ ...this.s, estoque: this.estoque }, u, obra, id, entrada),
    );
  }
}
