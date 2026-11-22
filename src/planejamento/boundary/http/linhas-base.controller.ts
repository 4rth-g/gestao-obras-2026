import { Body, Controller, Get, Post, Inject, Param } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  REPOSITORIO_LINHAS_BASE,
  type RepositorioLinhasBase,
  type ServicosLinhasBase,
} from "../../control/repositorio-linhas-base.ts";
import { operarLinhasBase } from "../../control/manter-linhas-base.ts";
import { esquemaAprovarLinhaBase } from "../../entity/esquema-linha-base.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento/obras/:codigo/linhas-base")
export class LinhasBaseController {
  constructor(
    @Inject(REPOSITORIO_LINHAS_BASE) private readonly repositorio: RepositorioLinhasBase,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ServicosLinhasBase["obras"],
  ) {}
  private deps(): ServicosLinhasBase {
    return {
      repositorio: this.repositorio,
      obras: this.obras,
      gerarId: randomUUID,
      agora: () => new Date().toISOString(),
      revisar: (estado, contexto) =>
        createHash("sha256").update(JSON.stringify({ estado, contexto })).digest("hex"),
    };
  }
  @Get() async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("codigo") obra: string) {
    return responder(await operarLinhasBase(this.deps(), u, obra, "listar"));
  }
  @Get("previa") @Perfis("gestor", "administrador") async previa(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
  ) {
    return responder(await operarLinhasBase(this.deps(), u, obra, "previa"));
  }
  @Get(":id") async comparar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
    @Param("id") id: string,
  ) {
    return responder(await operarLinhasBase(this.deps(), u, obra, "comparar", undefined, id));
  }
  @Post()
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaAprovarLinhaBase, { io: "input" }) as object })
  async aprovar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") obra: string,
    @Body() corpo: unknown,
  ) {
    return responder(await operarLinhasBase(this.deps(), u, obra, "aprovar", corpo));
  }
}
