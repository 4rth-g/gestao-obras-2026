import { Body, Controller, Get, Inject, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { REPOSITORIO_MARCOS, type RepositorioMarcos } from "../../control/repositorio-marcos.ts";
import type { ConsultaObrasPlanejamento } from "../../control/repositorio-etapas.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  manterMarco,
  listarMarcos,
  listarObrasMarcos,
  listarApoiosMarcos,
} from "../../control/manter-marcos.ts";
import { esquemaDadosMarco, esquemaEdicaoMarco } from "../../entity/esquema-marco.ts";
import { esquemaVersao } from "../../entity/esquema-manutencao.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento")
export class MarcosController {
  constructor(
    @Inject(REPOSITORIO_MARCOS) private readonly repositorio: RepositorioMarcos,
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
  @Get("marcos/obras")
  async obrasPermitidas(@UsuarioAtual() u: UsuarioAutenticado) {
    return responder(await listarObrasMarcos(this.deps(), u));
  }
  @Get("obras/:codigo/marcos")
  async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("codigo") codigo: string) {
    return responder(await listarMarcos(this.deps(), u, codigo));
  }
  @Get("obras/:codigo/apoios-marcos")
  @Perfis("gestor", "administrador")
  async apoios(@UsuarioAtual() u: UsuarioAutenticado, @Param("codigo") codigo: string) {
    return responder(await listarApoiosMarcos(this.deps(), u, codigo));
  }
  @Post("obras/:codigo/marcos")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaDadosMarco, { io: "input" }) as object })
  async cadastrar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
  ) {
    return responder(await manterMarco(this.deps(), u, codigo, "cadastrar", corpo));
  }
  @Patch("obras/:codigo/marcos/:id")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaEdicaoMarco, { io: "input" }) as object })
  async editar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await manterMarco(this.deps(), u, codigo, "editar", corpo, id));
  }
  @Post("obras/:codigo/marcos/:id/cancelamento")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaVersao, { io: "input" }) as object })
  async cancelar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await manterMarco(this.deps(), u, codigo, "cancelar", corpo, id));
  }
}
