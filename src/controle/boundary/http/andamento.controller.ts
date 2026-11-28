import {
  Body,
  Controller,
  Inject,
  Param,
  Post,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  UnauthorizedException,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  CONSULTA_PLANEJAMENTO,
  type ConsultaPlanejamento,
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
  type RecebimentoControlePlanejamento,
} from "../../control/fonte-planejamento.ts";
import {
  registrarAndamento,
  REPOSITORIO_ANDAMENTO,
  type RepositorioAndamento,
} from "../../control/registrar-andamento.ts";
@Controller("api/controle/obras/:obra/andamentos")
export class AndamentoController {
  constructor(
    @Inject(REPOSITORIO_ANDAMENTO) private readonly repo: RepositorioAndamento,
    @Inject(RECEBIMENTO_CONTROLE_PLANEJAMENTO)
    private readonly planejamento: RecebimentoControlePlanejamento,
    @Inject(CONSULTA_PLANEJAMENTO) private readonly consulta: ConsultaPlanejamento,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  @Post() async registrar(
    @UsuarioAtual() usuario: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Body() entrada: unknown,
  ) {
    const r = await registrarAndamento(
      this.repo,
      this.planejamento,
      this.consulta,
      this.obras,
      usuario,
      obra,
      entrada,
    );
    switch (r.tipo) {
      case "Registrado":
        return r;
      case "NaoAutenticado":
        throw new UnauthorizedException(r);
      case "AcessoNegado":
        throw new ForbiddenException(r);
      case "CamposInvalidos":
      case "ProgressoInvalido":
        throw new BadRequestException(r);
      case "Conflito":
      case "ChaveReutilizada":
      case "ObraEncerrada":
      case "AtividadeCancelada":
      case "NaoEncontrada":
        throw new ConflictException(r);
      default:
        throw new InternalServerErrorException(r);
    }
  }
}
