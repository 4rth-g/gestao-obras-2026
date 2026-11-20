import { Body, Controller, Get, Post, Inject, Param } from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiBody } from "@nestjs/swagger";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  REPOSITORIO_EXECUCAO,
  type RepositorioExecucao,
  type ServicosExecucao,
} from "../../control/repositorio-execucao.ts";
import {
  consultarExecucao,
  consultarProgresso,
  salvarProgresso,
} from "../../control/manter-execucao.ts";
import { esquemaAtualizarProgresso } from "../../entity/esquema-execucao.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento/obras/:codigo")
export class ExecucaoController {
  constructor(
    @Inject(REPOSITORIO_EXECUCAO) private readonly repositorio: RepositorioExecucao,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ServicosExecucao["obras"],
  ) {}
  private deps(): ServicosExecucao {
    return {
      repositorio: this.repositorio,
      obras: this.obras,
      gerarId: randomUUID,
      agora: () => new Date().toISOString(),
      hoje: () =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Fortaleza",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date()),
    };
  }
  @Get("execucao") async consultar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
  ) {
    return responder(await consultarExecucao(this.deps(), u, obra));
  }
  @Get("atividades/:id/progresso") async historico(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
    @Param("id") id: string,
  ) {
    return responder(await consultarProgresso(this.deps(), u, obra, id));
  }
  // Sem filtro global de gestor: o perfil Padrão pode ser responsável da própria Atividade.
  @Post("atividades/:id/progresso")
  @ApiBody({ schema: z.toJSONSchema(esquemaAtualizarProgresso, { io: "input" }) as object })
  async atualizar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await salvarProgresso(this.deps(), u, obra, id, corpo));
  }
}
