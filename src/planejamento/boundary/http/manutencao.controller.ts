import { Body, Controller, Delete, Inject, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual, Perfis } from "../../../servidor/autenticacao/decoradores.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import type { FonteObrasAtividades } from "../../control/repositorio-atividades.ts";
import {
  REPOSITORIO_MANUTENCAO,
  type RepositorioManutencao,
} from "../../control/repositorio-manutencao.ts";
import {
  editarEtapa,
  editarAtividade,
  excluirEtapa,
  cancelarAtividadePersistida,
} from "../../control/manter-estrutura.ts";
import {
  esquemaVersao,
  esquemaEdicaoEtapa,
  esquemaEdicaoAtividade,
  esquemaCancelamentoAtividade,
} from "../../entity/esquema-manutencao.ts";
import { responder } from "./responder.ts";
@ApiTags("planejamento")
@ApiBearerAuth()
@Perfis("gestor", "administrador")
@Controller("api/planejamento/obras/:codigo")
export class ManutencaoController {
  constructor(
    @Inject(REPOSITORIO_MANUTENCAO) private readonly repositorio: RepositorioManutencao,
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
  @Patch("etapas/:id")
  @ApiBody({ schema: z.toJSONSchema(esquemaEdicaoEtapa, { io: "input" }) as object })
  async etapa(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await editarEtapa(this.dependencias(), u, codigo, id, corpo));
  }
  @Delete("etapas/:id")
  @ApiBody({ schema: z.toJSONSchema(esquemaVersao, { io: "input" }) as object })
  async excluir(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await excluirEtapa(this.dependencias(), u, codigo, id, corpo));
  }
  @Patch("atividades/:id")
  @ApiBody({ schema: z.toJSONSchema(esquemaEdicaoAtividade, { io: "input" }) as object })
  async atividade(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await editarAtividade(this.dependencias(), u, codigo, id, corpo));
  }
  @Post("atividades/:id/cancelamento")
  @ApiBody({ schema: z.toJSONSchema(esquemaCancelamentoAtividade, { io: "input" }) as object })
  async cancelar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return responder(await cancelarAtividadePersistida(this.dependencias(), u, codigo, id, corpo));
  }
}
