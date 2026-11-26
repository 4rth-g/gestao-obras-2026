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
} from "@nestjs/common";

import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { Perfis } from "../../../servidor/autenticacao/decoradores.ts";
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

@ApiTags("ferramentas")
@ApiBearerAuth()
@Controller("api/ferramentas/itens")
export class ItensMaquinarioController {
  constructor(
    @Inject(REPOSITORIO_ITENS_MAQUINARIO)
    private readonly itens: RepositorioItensMaquinario,

    @Inject(CONSULTA_ITENS_MAQUINARIO)
    private readonly consulta: ConsultaItensMaquinario,
  ) {}

  // UC-FER-01 / T-FER-1 — Listar e filtrar itens.
  @Get()
  async listar(@Query() filtros: unknown) {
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
}
