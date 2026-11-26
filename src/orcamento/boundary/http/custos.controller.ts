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
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { paraErrosDeCampo } from "../../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { PrismaService } from "../../../servidor/prisma.service.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  consultarLivroRazao,
  estornarCusto,
  type FiltrosLivroRazao,
} from "../../control/gerenciar-custos.ts";
import { REPOSITORIO_CUSTOS, type RepositorioCustos } from "../../control/repositorio-custos.ts";
import { ORIGENS_CUSTO, esquemaEstornarCusto } from "../../entity/esquema-custo.ts";
import { CATEGORIAS_CUSTO } from "../../entity/esquema-orcamento.ts";

const esquemaFiltrosQuery = z.object({
  categoria: z.enum(CATEGORIAS_CUSTO).optional(),
  etapaId: z.string().trim().min(1).optional(),
  atividadeId: z.string().trim().min(1).optional(),
  origem: z.enum(ORIGENS_CUSTO).optional(),
  dataInicio: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inicial inválida")
    .optional(),
  dataFim: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data final inválida")
    .optional(),
});

@ApiTags("orcamento")
@ApiBearerAuth()
@Controller("api/obras/:obraCodigo/custos")
export class CustosController {
  constructor(
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
    @Inject(REPOSITORIO_CUSTOS) private readonly custos: RepositorioCustos,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async listar(
    @Param("obraCodigo") obraCodigo: string,
    @Query() query: Record<string, unknown>,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const validacao = esquemaFiltrosQuery.safeParse(query);
    if (!validacao.success) {
      throw new BadRequestException({
        tipo: "CamposInvalidos",
        erros: paraErrosDeCampo(validacao.error),
      });
    }

    const filtros: FiltrosLivroRazao = {
      ...(validacao.data.categoria ? { categoria: validacao.data.categoria } : {}),
      ...(validacao.data.etapaId ? { etapaId: validacao.data.etapaId } : {}),
      ...(validacao.data.atividadeId ? { atividadeId: validacao.data.atividadeId } : {}),
      ...(validacao.data.origem ? { origem: validacao.data.origem } : {}),
      ...(validacao.data.dataInicio ? { dataInicio: validacao.data.dataInicio } : {}),
      ...(validacao.data.dataFim ? { dataFim: validacao.data.dataFim } : {}),
    };

    const r = await consultarLivroRazao(
      { obras: this.obras, custos: this.custos },
      usuario,
      obraCodigo,
      filtros,
    );

    switch (r.tipo) {
      case "Consultado":
        return r;
      case "ObraNaoEncontrada":
        throw new NotFoundException(r);
      case "SemPermissao":
        throw new ForbiddenException(r);
    }
  }

  @Post(":custoId/estornos")
  @ApiBody({ schema: z.toJSONSchema(esquemaEstornarCusto, { io: "input" }) as object })
  async estornar(
    @Param("obraCodigo") obraCodigo: string,
    @Param("custoId") custoId: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const r = await this.prisma.transacionar(() =>
      estornarCusto(
        { obras: this.obras, custos: this.custos },
        usuario,
        obraCodigo,
        custoId,
        corpo,
      ),
    );

    switch (r.tipo) {
      case "Estornado":
        return r;
      case "CamposInvalidos":
      case "CustoNaoEstornavel":
      case "SaldoInsuficiente":
        throw new BadRequestException(r);
      case "ObraNaoEncontrada":
      case "CustoNaoEncontrado":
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
