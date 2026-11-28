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
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  REPOSITORIO_ESTORNOS,
  estornarCusto,
  type RepositorioEstornos,
} from "../../control/estornar-custo.ts";
@Controller("api/obras/:obra/orcamento/custos")
export class EstornosController {
  constructor(
    @Inject(REPOSITORIO_ESTORNOS) private readonly repo: RepositorioEstornos,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  @Get() async listar(@Param("obra") obra: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.repo.transacionar(async () => {
      const c = await this.obras.consultarContexto(obra, u, true);
      const podeEstornar = Boolean(
        c?.usuario.ativo &&
        (c.usuario.administrador || c.papeis.includes("Responsável financeiro")),
      );
      const podeConsultar =
        podeEstornar ||
        Boolean(
          c?.usuario.ativo &&
          ((c.usuario.gestor && c.papeis.includes("Gestor da obra")) ||
            c.papeis.includes("Integrante da equipe")),
        );
      if (!podeConsultar) throw new ForbiddenException();
      return {
        custos: await this.repo.listar(obra),
        podeEstornar: podeEstornar && !["Concluída", "Cancelada"].includes(c!.situacao),
      };
    });
  }
  @Post(":id/estornos") async estornar(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
    @Body() d: unknown,
  ) {
    const r = await estornarCusto(this.repo, this.obras, u, obra, id, d);
    switch (r.tipo) {
      case "Sucesso":
        return r;
      case "SemPermissao":
        throw new ForbiddenException(r);
      case "NaoEncontrado":
        throw new NotFoundException(r);
      case "CamposInvalidos":
        throw new BadRequestException(r);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(r);
      default:
        throw new ConflictException(r);
    }
  }
}
