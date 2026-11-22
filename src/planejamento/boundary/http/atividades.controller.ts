import { Body, Controller, Get, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual, Perfis } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  REPOSITORIO_ATIVIDADES,
  type RepositorioAtividades,
  type FonteObrasAtividades,
} from "../../control/repositorio-atividades.ts";
import {
  cadastrarAtividade,
  consultarAtividades,
  consultarResponsaveis,
} from "../../control/manter-atividades.ts";
import { esquemaDadosAtividade } from "../../entity/esquema-atividade.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento/obras/:codigo")
export class AtividadesController {
  constructor(
    @Inject(REPOSITORIO_ATIVIDADES) private readonly repositorio: RepositorioAtividades,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: FonteObrasAtividades,
  ) {}
  private dependencias() {
    return {
      repositorio: this.repositorio,
      obras: this.obras,
      gerarId: randomUUID,
      agora: () => new Date().toISOString(),
    };
  }
  @Get("atividades")
  async listar(@UsuarioAtual() usuario: UsuarioAutenticado, @Param("codigo") codigo: string) {
    return responder(await consultarAtividades(this.dependencias(), usuario, codigo));
  }
  @Get("responsaveis-planejamento")
  @Perfis("gestor", "administrador")
  async responsaveis(@UsuarioAtual() usuario: UsuarioAutenticado, @Param("codigo") codigo: string) {
    return responder(await consultarResponsaveis(this.dependencias(), usuario, codigo));
  }
  @Post("atividades")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaDadosAtividade, { io: "input" }) as object })
  async cadastrar(
    @UsuarioAtual() usuario: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
  ) {
    return responder(await cadastrarAtividade(this.dependencias(), usuario, codigo, corpo));
  }
}
