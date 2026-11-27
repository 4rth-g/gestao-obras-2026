import { Body, Controller, HttpException, Inject, Post } from "@nestjs/common";

import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";

import { UsuarioAtual, Perfis } from "../../../servidor/autenticacao/decoradores.ts";

import { REPOSITORIO_AGENDA, type RepositorioAlocacao } from "../../control/repositorio-agenda.ts";

import {
  alocarItem,
  CONSULTA_OBRAS_ALOCACAO,
  CONSULTA_ATIVIDADES_ALOCACAO,
  type ConsultaAlocacaoObras,
  type ConsultaAlocacaoPlanejamento,
} from "../../control/alocar-item.ts";

@ApiTags("ferramentas")
@ApiBearerAuth()
@Controller("api/ferramentas/alocacoes")
export class AlocacoesMaquinarioController {
  constructor(
    @Inject(REPOSITORIO_AGENDA)
    private readonly agenda: RepositorioAlocacao,

    @Inject(CONSULTA_OBRAS_ALOCACAO)
    private readonly obras: ConsultaAlocacaoObras,

    @Inject(CONSULTA_ATIVIDADES_ALOCACAO)
    private readonly planejamento: ConsultaAlocacaoPlanejamento,
  ) {}

  // UC-FER-03 / RF-FER-04 e RF-FER-05.
  @Post()
  @Perfis("gestor", "administrador")
  async criar(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const resultado = await alocarItem(corpo, usuario, this.agenda, this.obras, this.planejamento);

    if (resultado.tipo === "Alocada") {
      return {
        id: resultado.id,
        reservaSubstituidaId: resultado.reservaSubstituidaId,
      };
    }

    const status = {
      DadosInvalidos: 400,
      SemPermissao: 403,
      ObraEncerrada: 409,
      AtividadeInvalida: 400,
      ItemNaoEncontrado: 404,
      ItemInativo: 409,
      Conflito: 409,
      IntegracaoPessoasIndisponivel: 503,
      ErroInterno: 500,
    } as const;

    throw new HttpException(resultado, status[resultado.tipo]);
  }
}
