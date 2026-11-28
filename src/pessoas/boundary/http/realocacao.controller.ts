import {
  Controller,
  Get,
  Post,
  Param,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
} from "@nestjs/common";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { RealocacaoService } from "./realocacao.service.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (r.tipo === "RealocacoesConsultadas" || r.tipo === "SolicitacaoAtendida") return r;
  if (r.tipo === "AcessoNegado") throw new ForbiddenException(r);
  if (r.tipo === "CamposInvalidos") throw new BadRequestException(r);
  if (r.tipo === "NaoEncontrada") throw new NotFoundException(r);
  if (r.tipo === "ObraEncerrada") throw new ConflictException(r);
  throw new InternalServerErrorException(r);
}
@Controller("api/pessoas/obras/:obra/realocacoes")
export class RealocacaoController {
  constructor(private readonly servico: RealocacaoService) {}
  @Get() async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("obra") obra: string) {
    return responder(await this.servico.listar(u, obra));
  }
  @Post(":id/atender") async atender(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("id") id: string,
  ) {
    return responder(await this.servico.atender(u, obra, id));
  }
}
