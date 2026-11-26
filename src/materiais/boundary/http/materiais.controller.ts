import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  InternalServerErrorException,
  Param,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
} from "../../control/fonte-obras.ts";
import {
  confirmarRecebimentoTransferencia,
  consultarDepositosDaObra,
  consultarTransferenciasPendentesDaObra,
  registrarEntradaMaterial,
  registrarTransferenciaMaterial,
  type ResultadoMovimentacao,
} from "../../control/movimentar-materiais.ts";
import {
  REPOSITORIO_MATERIAIS,
  type RepositorioMateriais,
} from "../../control/repositorio-materiais.ts";
import {
  esquemaRegistrarEntrada,
  esquemaRegistrarTransferencia,
} from "../../entity/esquema-movimentacao.ts";

function responderMovimentacao(res: ResultadoMovimentacao) {
  switch (res.tipo) {
    case "Registrada":
    case "Confirmada":
      return res;
    case "CamposInvalidos":
      throw new BadRequestException(res);
    case "SemPermissao":
      throw new ForbiddenException(res);
    case "ObraEncerrada":
    case "RegraNegocio":
      throw new ConflictException(res);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(res);
  }
}

@ApiTags("materiais")
@ApiBearerAuth()
@Controller("api/materiais")
export class MateriaisController {
  constructor(
    @Inject(REPOSITORIO_MATERIAIS) private readonly repo: RepositorioMateriais,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}

  @Get("catalogo")
  listarCatalogo() {
    return this.repo.listarMateriaisAtivos();
  }

  @Get("obras/:codigo/depositos")
  async listarDepositos(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const res = await consultarDepositosDaObra(this.repo, this.obras, usuario, codigo);
    if (res.tipo === "SemPermissao") throw new ForbiddenException(res);
    return res.dados;
  }

  @Get("obras/:codigo/transferencias-pendentes")
  async listarTransferenciasPendentes(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const res = await consultarTransferenciasPendentesDaObra(
      this.repo,
      this.obras,
      usuario,
      codigo,
    );
    if (res.tipo === "SemPermissao") throw new ForbiddenException(res);
    return res.dados;
  }

  @Post("entradas")
  @ApiBody({ schema: z.toJSONSchema(esquemaRegistrarEntrada, { io: "input" }) as object })
  async registrarEntrada(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    return responderMovimentacao(
      await registrarEntradaMaterial(this.repo, this.obras, usuario, corpo),
    );
  }

  @Post("transferencias")
  @ApiBody({ schema: z.toJSONSchema(esquemaRegistrarTransferencia, { io: "input" }) as object })
  async registrarTransferencia(
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    return responderMovimentacao(
      await registrarTransferenciaMaterial(this.repo, this.obras, usuario, corpo),
    );
  }

  @Post("obras/:codigo/transferencias/:id/confirmar")
  async confirmarTransferencia(
    @Param("codigo") codigo: string,
    @Param("id") id: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    return responderMovimentacao(
      await confirmarRecebimentoTransferencia(this.repo, this.obras, usuario, codigo, {
        movimentacaoId: id,
      }),
    );
  }
}
