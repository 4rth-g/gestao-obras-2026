import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  InternalServerErrorException,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { buscarProfissionais, cadastrarProfissional } from "../../control/manter-profissionais.ts";
import { REPOSITORIO_OBRAS, type RepositorioObras } from "../../control/repositorio-obras.ts";
import { esquemaProfissionalTecnico } from "../../entity/esquema-obra.ts";

/** Fronteira HTTP do UC-OBR-07 (T-OBR-7): Profissionais técnicos. */
@ApiTags("obras")
@ApiBearerAuth()
@Controller("api/profissionais-tecnicos")
export class ProfissionaisTecnicosController {
  constructor(@Inject(REPOSITORIO_OBRAS) private readonly obras: RepositorioObras) {}

  @Get()
  buscar(@Query("texto") texto: string, @UsuarioAtual() usuario: UsuarioAutenticado) {
    return buscarProfissionais(this.obras, usuario, texto ?? "");
  }

  @Post()
  @ApiBody({ schema: z.toJSONSchema(esquemaProfissionalTecnico, { io: "input" }) as object })
  async cadastrar(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const resultado = await cadastrarProfissional(this.obras, usuario, corpo);
    switch (resultado.tipo) {
      case "ProfissionalCadastrado":
        return resultado; // 201
      case "CamposInvalidos":
        throw new BadRequestException(resultado);
      case "RegistroEmUso":
        throw new ConflictException(resultado);
      case "SemPermissao":
        throw new ForbiddenException(resultado);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(resultado);
    }
  }
}
