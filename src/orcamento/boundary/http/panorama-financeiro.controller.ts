import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  InternalServerErrorException,
  Param,
  Query,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  consultarPanoramaFinanceiro,
  REPOSITORIO_PANORAMA_FINANCEIRO,
  type RepositorioPanoramaFinanceiro,
} from "../../control/consultar-panorama.ts";
@Controller("api/obras/:obra/orcamento/panorama")
export class PanoramaFinanceiroController {
  constructor(
    @Inject(REPOSITORIO_PANORAMA_FINANCEIRO) private readonly repo: RepositorioPanoramaFinanceiro,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  @Get() async consultar(
    @Param("obra") obra: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query() filtro: unknown,
  ) {
    const r = await consultarPanoramaFinanceiro(this.repo, this.obras, u, obra, filtro);
    switch (r.tipo) {
      case "PanoramaFinanceiro":
      case "ResumoFinanceiro":
        return r;
      case "SemPermissao":
        throw new ForbiddenException(r);
      case "FiltroInvalido":
        throw new BadRequestException(r);
      case "FalhaAoConsultar":
        throw new InternalServerErrorException(r);
    }
  }
}
