import {
  CONSULTA_IDENTIDADE_ATUAL,
  type ConsultaIdentidadeAtual,
  podeManterMaquinario,
} from "../../control/consulta-locacao.ts";
import {
  CONSULTA_LOCACAO_COMPRAS,
  TRANSACAO_ITENS,
  type ConsultaLocacao,
  type TransacaoItens,
} from "../../control/consulta-locacao.ts";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  InternalServerErrorException,
  Post,
  Query,
  Put,
  Param,
  NotFoundException,
  ForbiddenException,
  Delete,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { alterarItemMaquinario } from "../../control/alterar-item-maquinario.ts";

import {
  REPOSITORIO_ALTERACAO_ITENS,
  type RepositorioAlteracaoItens,
} from "../../control/repositorio-alteracao-itens.ts";

import { esquemaAlteracaoItemMaquinario } from "../../entity/esquema-alteracao-item-maquinario.ts";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { cadastrarItemMaquinario } from "../../control/cadastrar-item-maquinario.ts";
import { listarItensMaquinario } from "../../control/listar-itens-maquinario.ts";

import {
  CONSULTA_ITENS_MAQUINARIO,
  type ConsultaItensMaquinario,
} from "../../control/repositorio-listagem-itens.ts";

import {
  REPOSITORIO_ITENS_MAQUINARIO,
  type RepositorioItensMaquinario,
} from "../../control/repositorio-itens-maquinario.ts";

import { esquemaCadastroItemMaquinario } from "../../entity/esquema-item-maquinario.ts";

import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";

import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";

import {
  AUTORIZACAO_LISTAGEM_ITENS,
  podeListarItens,
  type AutorizacaoListagemItens,
} from "../../control/autorizar-listagem-itens.ts";

import { gerenciarQualificacao } from "../../control/gerenciar-qualificacoes.ts";
import type { ResultadoQualificacoes } from "../../control/gerenciar-qualificacoes.ts";

import {
  REPOSITORIO_QUALIFICACOES,
  CONSULTA_QUALIFICACOES_PES_FER,
  type RepositorioQualificacoes,
  type ConsultaQualificacoesPES,
} from "../../control/repositorio-qualificacoes.ts";

@ApiTags("ferramentas")
@ApiBearerAuth()
@Controller("api/ferramentas/itens")
export class ItensMaquinarioController {
  constructor(
    @Inject(CONSULTA_IDENTIDADE_ATUAL) private readonly identidade: ConsultaIdentidadeAtual,
    @Inject(REPOSITORIO_ITENS_MAQUINARIO)
    private readonly itens: RepositorioItensMaquinario,

    @Inject(CONSULTA_ITENS_MAQUINARIO)
    private readonly consulta: ConsultaItensMaquinario,

    @Inject(REPOSITORIO_ALTERACAO_ITENS)
    private readonly alteracao: RepositorioAlteracaoItens,

    @Inject(AUTORIZACAO_LISTAGEM_ITENS)
    private readonly autorizacao: AutorizacaoListagemItens,

    @Inject(REPOSITORIO_QUALIFICACOES)
    private readonly qualificacoes: RepositorioQualificacoes,

    @Optional()
    @Inject(CONSULTA_QUALIFICACOES_PES_FER)
    private readonly consultaPES?: ConsultaQualificacoesPES,
    @Optional() @Inject(CONSULTA_LOCACAO_COMPRAS) private readonly locacoes?: ConsultaLocacao,
    @Optional() @Inject(TRANSACAO_ITENS) private readonly transacao?: TransacaoItens,
  ) {}

  // UC-FER-01 / T-FER-1 — Consulta autorizada pela ERS.
  @Get()
  async listar(@UsuarioAtual() usuario: UsuarioAutenticado, @Query() filtros: unknown) {
    if (!(await podeListarItens(usuario, this.autorizacao))) {
      throw new ForbiddenException("Sem permissão para consultar o catálogo");
    }

    const resultado = await listarItensMaquinario(filtros, this.consulta);

    switch (resultado.tipo) {
      case "ItensListados":
        return resultado.itens;

      case "DadosInvalidos":
        throw new BadRequestException(resultado);

      case "ErroInterno":
        throw new InternalServerErrorException(resultado);
    }
  }

  // UC-FER-01 / RF-FER-01 — Cadastrar item.
  @Post()
  @Perfis("gestor", "administrador")
  @ApiBody({
    schema: z.toJSONSchema(esquemaCadastroItemMaquinario, {
      io: "input",
    }) as object,
  })
  async cadastrar(@Body() corpo: unknown, @UsuarioAtual() usuario?: UsuarioAutenticado) {
    if (!(await podeManterMaquinario(usuario, this.identidade))) throw new ForbiddenException();
    const executar = () => cadastrarItemMaquinario(corpo, this.itens, this.locacoes);
    const resultado = await (this.transacao ? this.transacao.executar(executar) : executar());

    switch (resultado.tipo) {
      case "Cadastrado":
        return resultado;

      case "DadosInvalidos":
        throw new BadRequestException(resultado);

      case "IdentificacaoEmUso":
        throw new ConflictException(resultado);

      case "ErroInterno":
        throw new InternalServerErrorException(resultado);
    }
  }

  // UC-FER-01 / RF-FER-01 — Alteração de item.
  @Put(":id")
  @Perfis("gestor", "administrador")
  @ApiBody({
    schema: z.toJSONSchema(esquemaAlteracaoItemMaquinario, {
      io: "input",
    }) as object,
  })
  async alterar(
    @Param("id") id: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario?: UsuarioAutenticado,
  ) {
    if (!(await podeManterMaquinario(usuario, this.identidade))) throw new ForbiddenException();
    const resultado = await alterarItemMaquinario(id, corpo, this.alteracao);

    switch (resultado.tipo) {
      case "Alterado":
        return resultado;

      case "DadosInvalidos":
        throw new BadRequestException(resultado);

      case "NaoEncontrado":
        throw new NotFoundException(resultado);

      case "IdentificacaoEmUso":
        throw new ConflictException(resultado);

      case "ErroInterno":
        throw new InternalServerErrorException(resultado);
    }
  }

  // UC-FER-01 / RF-FER-02 — Consultar qualificações exigidas.
  @Get(":id/qualificacoes")
  async listarQualificacoes(@UsuarioAtual() usuario: UsuarioAutenticado, @Param("id") id: string) {
    if (!(await podeListarItens(usuario, this.autorizacao))) {
      throw new ForbiddenException();
    }

    if (!z.uuid().safeParse(id).success) {
      throw new BadRequestException({ campo: "id" });
    }

    const tipo = await this.qualificacoes.buscarTipoItem(id);

    if (tipo === null) throw new NotFoundException();
    if (tipo !== "equipamento") throw new ConflictException();

    return this.qualificacoes.listar(id);
  }

  // UC-FER-01 / RF-FER-02 — Incluir qualificação exigida.
  @Post(":id/qualificacoes")
  @Perfis("gestor", "administrador")
  async incluirQualificacao(
    @Param("id") id: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario?: UsuarioAutenticado,
  ) {
    if (!(await podeManterMaquinario(usuario, this.identidade))) throw new ForbiddenException();
    return this.responderQualificacao(
      await gerenciarQualificacao("incluir", id, corpo, this.qualificacoes, this.consultaPES),
    );
  }

  // UC-FER-01 / RF-FER-02 — Remover qualificação exigida.
  @Delete(":id/qualificacoes/:qualificacaoId")
  @Perfis("gestor", "administrador")
  async removerQualificacao(
    @Param("id") id: string,
    @Param("qualificacaoId") qualificacaoId: string,
    @UsuarioAtual() usuario?: UsuarioAutenticado,
  ) {
    if (!(await podeManterMaquinario(usuario, this.identidade))) throw new ForbiddenException();
    return this.responderQualificacao(
      await gerenciarQualificacao("remover", id, { qualificacaoId }, this.qualificacoes),
    );
  }

  private responderQualificacao(resultado: ResultadoQualificacoes) {
    switch (resultado.tipo) {
      case "Incluida":
      case "Removida":
        return resultado;

      case "JaExigida":
      case "NaoEquipamento":
        throw new ConflictException(resultado);

      case "NaoExigida":
      case "NaoEncontrado":
        throw new NotFoundException(resultado);

      case "QualificacaoInexistente":
      case "DadosInvalidos":
        throw new BadRequestException(resultado);

      case "IntegracaoIndisponivel":
        throw new ServiceUnavailableException(resultado);

      case "ErroInterno":
        throw new InternalServerErrorException(resultado);
    }
  }
}
