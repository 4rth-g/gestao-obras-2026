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
  Patch,
  Post,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { camposInvalidos } from "../../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { cadastrarObra } from "../../control/cadastrar-obra.ts";
import { ObraAplicacao } from "../../control/obra-aplicacao.ts";
import { REPOSITORIO_OBRAS, type RepositorioObras } from "../../control/repositorio-obras.ts";
import { esquemaAlterarSituacao, esquemaObra } from "../../entity/esquema-obra.ts";

/** Fronteira HTTP do módulo Obras: traduz requisições em chamadas ao control. */
@ApiTags("obras")
@ApiBearerAuth()
@Controller("api/obras")
export class ObrasController {
  private readonly aplicacao: ObraAplicacao;

  constructor(@Inject(REPOSITORIO_OBRAS) private readonly obras: RepositorioObras) {
    this.aplicacao = new ObraAplicacao(obras);
  }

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

  @Get(":codigo")
  async consultarPanorama(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const panorama = await this.aplicacao.consultarPanorama(usuario, codigo);
    if (!panorama) throw new NotFoundException({ tipo: "ObraNaoEncontrada" });
    return panorama;
  }

  @Get(":codigo/historico")
  async consultarHistorico(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const resultado = await this.aplicacao.consultarHistorico(usuario, codigo);
    switch (resultado.tipo) {
      case "Historico":
        return resultado.registros;
      case "ObraNaoEncontrada":
        throw new NotFoundException(resultado);
      case "SemPermissao":
        throw new ForbiddenException(resultado);
    }
  }

  @Patch(":codigo/situacao")
  @ApiBody({ schema: z.toJSONSchema(esquemaAlterarSituacao, { io: "input" }) as object })
  async alterarSituacao(
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada = esquemaAlterarSituacao.safeParse(corpo);
    if (!entrada.success) throw new BadRequestException(camposInvalidos(entrada.error));
    const { destino, justificativa, versao } = entrada.data;
    const resultado = await this.aplicacao.alterarSituacao(
      usuario,
      codigo,
      destino,
      justificativa,
      versao,
    );
    switch (resultado.tipo) {
      case "Transicionada":
        return resultado; // 200
      case "TransicaoNaoPermitida":
      case "SemResponsavelTecnico":
      case "JustificativaCurta":
        throw new UnprocessableEntityException(resultado);
      case "ObraNaoEncontrada":
        throw new NotFoundException(resultado);
      case "SemPermissao":
        throw new ForbiddenException(resultado);
      case "Conflito":
        throw new ConflictException(resultado);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(resultado);
    }
  }
}
