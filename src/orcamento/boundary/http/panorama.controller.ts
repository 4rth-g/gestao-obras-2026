import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { paraErrosDeCampo } from "../../../compartilhado/erros-de-campo.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  consultarPanoramaFinanceiro,
  type FiltrosPanoramaFinanceiro,
} from "../../control/consultar-panorama.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  CONSULTA_PLANEJAMENTO,
  type ConsultaPlanejamento,
} from "../../control/fonte-planejamento.ts";
import { REPOSITORIO_CUSTOS, type RepositorioCustos } from "../../control/repositorio-custos.ts";
import {
  REPOSITORIO_ORCAMENTO,
  type RepositorioOrcamento,
} from "../../control/repositorio-orcamento.ts";
import { ORIGENS_CUSTO } from "../../entity/esquema-custo.ts";
import { CATEGORIAS_CUSTO } from "../../entity/esquema-orcamento.ts";

const esquemaFiltrosPanoramaQuery = z.object({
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
@Controller("api/obras/:obraCodigo/panorama-financeiro")
export class PanoramaController {
  constructor(
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
    @Inject(REPOSITORIO_ORCAMENTO) private readonly orcamentos: RepositorioOrcamento,
    @Inject(REPOSITORIO_CUSTOS) private readonly custos: RepositorioCustos,
    @Inject(CONSULTA_PLANEJAMENTO) private readonly planejamento: ConsultaPlanejamento,
  ) {}

  @Get()
  async consultar(
    @Param("obraCodigo") obraCodigo: string,
    @Query() query: Record<string, unknown>,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const validacao = esquemaFiltrosPanoramaQuery.safeParse(query);
    if (!validacao.success) {
      throw new BadRequestException({
        tipo: "CamposInvalidos",
        erros: paraErrosDeCampo(validacao.error),
      });
    }

    const filtros: FiltrosPanoramaFinanceiro = {
      ...(validacao.data.categoria ? { categoria: validacao.data.categoria } : {}),
      ...(validacao.data.etapaId ? { etapaId: validacao.data.etapaId } : {}),
      ...(validacao.data.atividadeId ? { atividadeId: validacao.data.atividadeId } : {}),
      ...(validacao.data.origem ? { origem: validacao.data.origem } : {}),
      ...(validacao.data.dataInicio ? { dataInicio: validacao.data.dataInicio } : {}),
      ...(validacao.data.dataFim ? { dataFim: validacao.data.dataFim } : {}),
    };

    const r = await consultarPanoramaFinanceiro(
      {
        obras: this.obras,
        orcamentos: this.orcamentos,
        custos: this.custos,
        planejamento: this.planejamento,
      },
      usuario,
      obraCodigo,
      filtros,
    );

    switch (r.tipo) {
      case "Consultado":
        return r;
      case "ObraNaoEncontrada":
        throw new NotFoundException(r);
      case "AcessoNegado":
        throw new ForbiddenException(r);
    }
  }
}
