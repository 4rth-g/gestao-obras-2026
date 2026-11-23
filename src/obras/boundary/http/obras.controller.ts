import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  InternalServerErrorException,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { cadastrarObra } from "../../control/cadastrar-obra.ts";
import { REPOSITORIO_OBRAS, type RepositorioObras } from "../../control/repositorio-obras.ts";
import { esquemaObra } from "../../entity/esquema-obra.ts";

/** Fronteira HTTP do módulo Obras: traduz requisições em chamadas ao control. */
@ApiTags("obras")
@ApiBearerAuth()
@Controller("api/obras")
export class ObrasController {
  constructor(@Inject(REPOSITORIO_OBRAS) private readonly obras: RepositorioObras) {}

  @Get()
  listar(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.obras.listar(usuario);
  }

  @Post()
  @Perfis("gestor", "administrador") // UC-OBR-01: perfis Gestor e Administrador (ERS)
  // O schema do OpenAPI sai do mesmo schema Zod usado na tela e no control.
  @ApiBody({ schema: z.toJSONSchema(esquemaObra, { io: "input" }) as object })
  async cadastrar(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const resultado = await cadastrarObra(this.obras, usuario, corpo);
    switch (resultado.tipo) {
      case "Cadastrada":
        return resultado; // 201
      case "CamposInvalidos":
        throw new BadRequestException(resultado);
      case "NomeEmUso":
        throw new ConflictException(resultado);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(resultado);
    }
  }
}
