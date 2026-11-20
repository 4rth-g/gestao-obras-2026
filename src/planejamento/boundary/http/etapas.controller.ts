import { Body, Controller, Get, Inject, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { UsuarioAtual, Perfis } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { cadastrarEtapa } from "../../control/cadastrar-etapa.ts";
import { listarEtapas, listarObrasPlanejamento } from "../../control/listar-etapas.ts";
import {
  REPOSITORIO_ETAPAS,
  type RepositorioEtapas,
  type ConsultaObrasPlanejamento,
} from "../../control/repositorio-etapas.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import { esquemaDadosEtapa } from "../../entity/esquema-etapa.ts";

import { responder } from "./responder.ts";

@ApiTags("planejamento")
@ApiBearerAuth()
@Controller("api/planejamento/obras")
export class EtapasController {
  constructor(
    @Inject(REPOSITORIO_ETAPAS) private readonly repositorio: RepositorioEtapas,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}

  @Get()
  async obrasPermitidas(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return responder(await listarObrasPlanejamento(this.repositorio, this.obras, usuario));
  }

  @Get(":codigo/etapas")
  async listar(@UsuarioAtual() usuario: UsuarioAutenticado, @Param("codigo") codigo: string) {
    return responder(await listarEtapas(this.repositorio, this.obras, usuario, codigo));
  }

  @Post(":codigo/etapas")
  @Perfis("gestor", "administrador")
  @ApiBody({ schema: z.toJSONSchema(esquemaDadosEtapa, { io: "input" }) as object })
  async cadastrar(
    @UsuarioAtual() usuario: UsuarioAutenticado,
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
  ) {
    return responder(
      await cadastrarEtapa(
        {
          repositorio: this.repositorio,
          obras: this.obras,
          gerarId: randomUUID,
          agora: () => new Date().toISOString(),
        },
        usuario,
        codigo,
        corpo,
      ),
    );
  }
}
