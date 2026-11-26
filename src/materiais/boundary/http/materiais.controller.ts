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
  CONSULTA_PLANEJAMENTO,
  type ConsultaPlanejamento,
} from "../../control/fonte-planejamento.ts";
import {
  PUBLICADOR_SAIDA_ORCAMENTO,
  type PublicadorSaidaOrcamento,
} from "../../control/integracao-orcamento.ts";
import {
  confirmarRecebimentoTransferencia,
  consultarDepositosDaObra,
  consultarReservasAtivasDaObra,
  consultarTransferenciasPendentesDaObra,
  registrarEntradaMaterial,
  registrarSaidaMaterial,
  registrarTransferenciaMaterial,
  type ResultadoMovimentacao,
} from "../../control/movimentar-materiais.ts";
import {
  REPOSITORIO_MATERIAIS,
  type RepositorioMateriais,
} from "../../control/repositorio-materiais.ts";
import {
  esquemaRegistrarEntrada,
  esquemaRegistrarSaida,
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

function extrairAtividadesDoPlano(plano: unknown): { id: string; nome: string }[] {
  if (!plano || typeof plano !== "object") return [];
  const obj = plano as Record<string, unknown>;
  const resultado: { id: string; nome: string }[] = [];

  const coletar = (lista: unknown) => {
    if (!Array.isArray(lista)) return;
    for (const item of lista) {
      if (item && typeof item === "object") {
        const reg = item as Record<string, unknown>;
        if (typeof reg.id === "string" && typeof reg.nome === "string") {
          resultado.push({ id: reg.id, nome: reg.nome });
        }
      }
    }
  };

  coletar(obj.atividades);
  if (Array.isArray(obj.etapas)) {
    for (const etapa of obj.etapas) {
      if (etapa && typeof etapa === "object") {
        coletar((etapa as Record<string, unknown>).atividades);
      }
    }
  }
  return resultado;
}

@ApiTags("materiais")
@ApiBearerAuth()
@Controller("api/materiais")
export class MateriaisController {
  constructor(
    @Inject(REPOSITORIO_MATERIAIS) private readonly repo: RepositorioMateriais,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
    @Inject(CONSULTA_PLANEJAMENTO) private readonly planejamento: ConsultaPlanejamento,
    @Inject(PUBLICADOR_SAIDA_ORCAMENTO) private readonly orcamento: PublicadorSaidaOrcamento,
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

  @Get("obras/:codigo/reservas-ativas")
  async listarReservasAtivas(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const res = await consultarReservasAtivasDaObra(this.repo, this.obras, usuario, codigo);
    if (res.tipo === "SemPermissao") throw new ForbiddenException(res);
    return res.dados;
  }

  @Get("obras/:codigo/atividades")
  async listarAtividades(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const res = await this.planejamento.consultarPlano(usuario, codigo);
    if (res.tipo === "AcessoNegado") throw new ForbiddenException(res);
    if (res.tipo !== "PlanoDisponibilizado") return [];
    return extrairAtividadesDoPlano(res.plano);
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

  @Post("saidas")
  @ApiBody({ schema: z.toJSONSchema(esquemaRegistrarSaida, { io: "input" }) as object })
  async registrarSaida(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    return responderMovimentacao(
      await registrarSaidaMaterial(
        this.repo,
        this.obras,
        this.planejamento,
        this.orcamento,
        usuario,
        corpo,
      ),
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
