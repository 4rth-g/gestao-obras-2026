import { Body, Controller, Delete, Get, Inject, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import type { ConsultaObrasPlanejamento } from "../../control/repositorio-etapas.ts";
import {
  REPOSITORIO_DEPENDENCIAS,
  type RepositorioDependencias,
} from "../../control/repositorio-dependencias.ts";
import { manterDependencia, listarDependencias } from "../../control/manter-dependencias.ts";
import {
  esquemaDadosDependencia,
  esquemaEdicaoDependencia,
} from "../../entity/esquema-dependencia.ts";
import { esquemaVersao } from "../../entity/esquema-manutencao.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento/obras/:codigo/dependencias")
export class DependenciasController {
  constructor(
    @Inject(REPOSITORIO_DEPENDENCIAS) private readonly repositorio: RepositorioDependencias,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  private deps() {
    return {
      repositorio: this.repositorio,
      obras: this.obras,
      gerarId: randomUUID,
      agora: () => new Date().toISOString(),
    };
  }
  @Get()
  async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("codigo") codigo: string) {
    return responder(await listarDependencias(this.deps(), u, codigo));
  }
  @Post()
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaDadosDependencia, { io: "input" }) as object })
  async cadastrar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
  ) {
    return responder(await manterDependencia(this.deps(), u, codigo, "cadastrar", corpo));
  }
  @Patch(":id")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaEdicaoDependencia, { io: "input" }) as object })
  async editar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await manterDependencia(this.deps(), u, codigo, "editar", corpo, id));
  }
  @Delete(":id")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaVersao, { io: "input" }) as object })
  async excluir(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await manterDependencia(this.deps(), u, codigo, "excluir", corpo, id));
  }
}
