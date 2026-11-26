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
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { buscarProprietario, cadastrarProprietario } from "../../control/manter-proprietarios.ts";
import { REPOSITORIO_OBRAS, type RepositorioObras } from "../../control/repositorio-obras.ts";
import { esquemaProprietario } from "../../entity/esquema-obra.ts";

/** Fronteira HTTP do UC-OBR-07 (T-OBR-7): Proprietários. */
@ApiTags("obras")
@ApiBearerAuth()
@Controller("api/proprietarios")
export class ProprietariosController {
  constructor(@Inject(REPOSITORIO_OBRAS) private readonly obras: RepositorioObras) {}

  @Get()
  async buscar(@Query("documento") documento: string, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const proprietario = await buscarProprietario(this.obras, usuario, documento ?? "");
    if (!proprietario) throw new NotFoundException({ tipo: "ProprietarioNaoEncontrado" }); // A1
    return proprietario;
  }

  @Post()
  @ApiBody({ schema: z.toJSONSchema(esquemaProprietario, { io: "input" }) as object })
  async cadastrar(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const resultado = await cadastrarProprietario(this.obras, usuario, corpo);
    switch (resultado.tipo) {
      case "ProprietarioCadastrado":
        return resultado; // 201
      case "CamposInvalidos":
        throw new BadRequestException(resultado);
      case "DocumentoEmUso":
        throw new ConflictException(resultado);
      case "SemPermissao":
        throw new ForbiddenException(resultado);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(resultado);
    }
  }
}
