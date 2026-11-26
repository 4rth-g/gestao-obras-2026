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

@ApiTags("ferramentas")
@ApiBearerAuth()
@Controller("api/ferramentas/itens")
export class ItensMaquinarioController {
  constructor(
    @Inject(REPOSITORIO_ITENS_MAQUINARIO)
    private readonly itens: RepositorioItensMaquinario,

    @Inject(CONSULTA_ITENS_MAQUINARIO)
    private readonly consulta: ConsultaItensMaquinario,

    @Inject(REPOSITORIO_ALTERACAO_ITENS)
    private readonly alteracao: RepositorioAlteracaoItens,

    @Inject(AUTORIZACAO_LISTAGEM_ITENS)
    private readonly autorizacao: AutorizacaoListagemItens,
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
  async cadastrar(@Body() corpo: unknown) {
    const resultado = await cadastrarItemMaquinario(corpo, this.itens);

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
  async alterar(@Param("id") id: string, @Body() corpo: unknown) {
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
}
