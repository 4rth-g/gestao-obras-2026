import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  InternalServerErrorException,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { AlocacoesService } from "./alocacoes.service.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (["AlocacoesConsultadas", "AlocacaoGravada", "DisponibilidadeConsultada"].includes(r.tipo))
    return r;
  if (r.tipo === "AcessoNegado") throw new ForbiddenException(r);
  if (
    ["ConflitoAgenda", "ChaveReutilizada", "ObraEncerrada", "AtividadeCancelada"].includes(r.tipo)
  )
    throw new ConflictException(r);
  if (r.tipo.startsWith("Falha")) throw new InternalServerErrorException(r);
  throw new BadRequestException(r);
}
@Controller("api/pessoas/obras/:obra/alocacoes")
export class AlocacoesController {
  constructor(private readonly servico: AlocacoesService) {}
  @Get() async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("obra") obra: string) {
    return responder(await this.servico.listar(u, obra));
  }
  @Post() async alocar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Body() dados: unknown,
  ) {
    return responder(await this.servico.alocar(u, obra, dados));
  }
  @Get("disponibilidade/:pessoa") async disponibilidade(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("pessoa") pessoa: string,
    @Query("inicio") inicio: string,
    @Query("fim") fim: string,
  ) {
    return responder(await this.servico.consultar(u, obra, pessoa, { inicio, fim }));
  }
}
