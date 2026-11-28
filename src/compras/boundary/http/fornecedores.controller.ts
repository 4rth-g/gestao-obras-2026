import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  alterarFornecedor,
  cadastrarFornecedor,
  consultarHistoricoPedidosFornecedor,
  listarFornecedores,
  type ResultadoFornecedor,
} from "../../control/manter-fornecedores.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  REPOSITORIO_FORNECEDORES,
  type ConsultaObrasPlanejamento,
  type RepositorioFornecedores,
} from "../../control/repositorio-fornecedores.ts";
import {
  esquemaAlteracaoFornecedor,
  esquemaCadastroFornecedor,
} from "../../entity/esquema-fornecedor.ts";

function responderFornecedor(resultado: ResultadoFornecedor) {
  switch (resultado.tipo) {
    case "Sucesso":
      return resultado;
    case "SemPermissao":
      throw new ForbiddenException(resultado);
    case "CamposInvalidos":
      throw new BadRequestException(resultado);
    case "DocumentoJaCadastrado":
      throw new ConflictException(resultado);
    case "NaoEncontrado":
      throw new NotFoundException(resultado);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(resultado);
  }
}

/** Fronteira HTTP do UC-COM-03 (Manter Fornecedores). */
@ApiTags("compras")
@ApiBearerAuth()
@Controller("api/compras/fornecedores")
export class FornecedoresController {
  constructor(
    @Inject(REPOSITORIO_FORNECEDORES)
    private readonly fornecedores: RepositorioFornecedores,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO)
    private readonly consultaObras: ConsultaObrasPlanejamento,
  ) {}

  @Get()
  listar() {
    return listarFornecedores(this.fornecedores);
  }

  @Post()
  @Perfis("gestor", "administrador") // UC-COM-03 / RF-COM-01
  @ApiBody({
    schema: z.toJSONSchema(esquemaCadastroFornecedor, { io: "input" }) as object,
  })
  async cadastrar(@UsuarioAtual() usuario: UsuarioAutenticado, @Body() corpo: unknown) {
    const resultado = await cadastrarFornecedor(this.fornecedores, usuario, corpo);
    return responderFornecedor(resultado);
  }

  @Put(":id")
  @Perfis("gestor", "administrador") // UC-COM-03
  @ApiBody({
    schema: z.toJSONSchema(esquemaAlteracaoFornecedor, { io: "input" }) as object,
  })
  async alterar(
    @Param("id") id: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
    @Body() corpo: unknown,
  ) {
    const resultado = await alterarFornecedor(this.fornecedores, usuario, id, corpo);
    return responderFornecedor(resultado);
  }

  @Get(":id/pedidos")
  async historicoPedidos(@Param("id") id: string, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const resultado = await consultarHistoricoPedidosFornecedor(
      this.fornecedores,
      this.consultaObras,
      usuario,
      id,
    );
    switch (resultado.tipo) {
      case "Sucesso":
        return resultado;
      case "SemPermissao":
        throw new ForbiddenException(resultado);
      case "NaoEncontrado":
        throw new NotFoundException(resultado);
    }
  }
}
