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
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { PrismaService } from "../../../servidor/prisma.service.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  CONSULTA_PLANEJAMENTO,
  type ConsultaPlanejamento,
} from "../../control/fonte-planejamento.ts";
import {
  cadastrarOrcamento,
  consultarOrcamentoObra,
  consultarReferenciasEapOrcamento,
  revisarOrcamento,
} from "../../control/gerenciar-orcamento.ts";
import {
  REPOSITORIO_ORCAMENTO,
  type RepositorioOrcamento,
} from "../../control/repositorio-orcamento.ts";
import { esquemaCriarOrcamento, esquemaRevisarOrcamento } from "../../entity/esquema-orcamento.ts";

@ApiTags("orcamento")
@ApiBearerAuth()
@Controller("api/obras/:obraCodigo/orcamento")
export class OrcamentoController {
  constructor(
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
    @Inject(REPOSITORIO_ORCAMENTO) private readonly orcamentos: RepositorioOrcamento,
    @Inject(CONSULTA_PLANEJAMENTO) private readonly planejamento: ConsultaPlanejamento,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async consultar(
    @Param("obraCodigo") obraCodigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const r = await consultarOrcamentoObra(
      { obras: this.obras, orcamentos: this.orcamentos },
      usuario,
      obraCodigo,
    );

    switch (r.tipo) {
      case "Consultado":
      case "ConsultadoResumoCliente":
        return r;
      case "ObraNaoEncontrada":
        throw new NotFoundException(r);
      case "SemPermissao":
        throw new ForbiddenException(r);
    }
  }

  @Get("referencias-eap")
  async referenciasEap(
    @Param("obraCodigo") obraCodigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const r = await consultarReferenciasEapOrcamento(
      { obras: this.obras, planejamento: this.planejamento },
      usuario,
      obraCodigo,
    );

    switch (r.tipo) {
      case "ReferenciasDisponibilizadas":
        return r;
      case "ObraNaoEncontrada":
        throw new NotFoundException(r);
      case "SemPermissao":
        throw new ForbiddenException(r);
    }
  }

  @Post()
  @ApiBody({ schema: z.toJSONSchema(esquemaCriarOrcamento, { io: "input" }) as object })
  async cadastrar(
    @Param("obraCodigo") obraCodigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada =
      typeof corpo === "object" && corpo !== null ? { ...corpo, obraCodigo } : { obraCodigo };

    const r = await this.prisma.transacionar(() =>
      cadastrarOrcamento(
        { obras: this.obras, orcamentos: this.orcamentos, planejamento: this.planejamento },
        usuario,
        entrada,
      ),
    );

    switch (r.tipo) {
      case "Cadastrado":
        return r;
      case "CamposInvalidos":
        throw new BadRequestException(r);
      case "ObraNaoEncontrada":
        throw new NotFoundException(r);
      case "SemPermissao":
        throw new ForbiddenException(r);
      case "ObraEncerrada":
      case "OrcamentoJaExiste":
        throw new ConflictException(r);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(r);
    }
  }

  @Post("revisoes")
  @ApiBody({ schema: z.toJSONSchema(esquemaRevisarOrcamento, { io: "input" }) as object })
  async revisar(
    @Param("obraCodigo") obraCodigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const r = await this.prisma.transacionar(() =>
      revisarOrcamento(
        { obras: this.obras, orcamentos: this.orcamentos, planejamento: this.planejamento },
        usuario,
        obraCodigo,
        corpo,
      ),
    );

    switch (r.tipo) {
      case "Revisado":
        return r;
      case "CamposInvalidos":
        throw new BadRequestException(r);
      case "ObraNaoEncontrada":
      case "OrcamentoNaoEncontrado":
        throw new NotFoundException(r);
      case "SemPermissao":
        throw new ForbiddenException(r);
      case "ObraEncerrada":
        throw new ConflictException(r);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(r);
    }
  }
}
