import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Inject,
  InternalServerErrorException,
  NotFoundException,
  Post,
} from "@nestjs/common";

import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";

import { REPOSITORIO_AGENDA, type RepositorioAgenda } from "../../control/repositorio-agenda.ts";

import {
  reservarItem,
  CONSULTA_OBRAS_RESERVA,
  CONSULTA_ATIVIDADES_RESERVA,
  type ConsultaReservaObras,
  type ConsultaReservaPlanejamento,
} from "../../control/reservar-item.ts";

@ApiTags("ferramentas")
@ApiBearerAuth()
@Controller("api/ferramentas/reservas")
export class ReservasMaquinarioController {
  constructor(
    @Inject(REPOSITORIO_AGENDA)
    private readonly agenda: RepositorioAgenda,

    @Inject(CONSULTA_OBRAS_RESERVA)
    private readonly obras: ConsultaReservaObras,

    @Inject(CONSULTA_ATIVIDADES_RESERVA)
    private readonly planejamento: ConsultaReservaPlanejamento,
  ) {}

  // UC-FER-02 / RF-FER-03 — Reservar item.
  @Post()
  async reservar(@UsuarioAtual() usuario: UsuarioAutenticado, @Body() corpo: unknown) {
    const resultado = await reservarItem(
      corpo,
      usuario,
      this.agenda,
      this.obras,
      this.planejamento,
    );

    switch (resultado.tipo) {
      case "Reservada":
        return resultado;

      case "DadosInvalidos":
      case "AtividadeInvalida":
        throw new BadRequestException(resultado);

      case "SemPermissao":
        throw new ForbiddenException(resultado);

      case "ItemNaoEncontrado":
        throw new NotFoundException(resultado);

      case "ItemInativo":
      case "Conflito":
        throw new ConflictException(resultado);

      case "ErroInterno":
        throw new InternalServerErrorException(resultado);
    }
  }
}
