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
  Patch,
  Post,
  Put,
  Query,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { camposInvalidos } from "../../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import { cadastrarObra } from "../../control/cadastrar-obra.ts";
import { DIRETORIO_USUARIOS, type DiretorioUsuarios } from "../../control/diretorio-usuarios.ts";
import {
  ObraAplicacao,
  type ResultadoDadosGerais,
  type ResultadoVinculos,
} from "../../control/obra-aplicacao.ts";
import { REPOSITORIO_OBRAS, type RepositorioObras } from "../../control/repositorio-obras.ts";
import {
  esquemaAlterarSituacao,
  esquemaCadastroObra,
  esquemaDesignarGestor,
  esquemaObra,
  esquemaResponsavelTecnico,
  esquemaVersao,
  esquemaVincular,
} from "../../entity/esquema-obra.ts";

/**
 * Fronteira HTTP do módulo Obras: traduz requisições em chamadas ao control.
 * Não há rota de exclusão de obras (RF-OBR-28): a obra é encerrada por Concluída ou Cancelada.
 */
@ApiTags("obras")
@ApiBearerAuth()
@Controller("api/obras")
export class ObrasController {
  private readonly aplicacao: ObraAplicacao;

  constructor(
    @Inject(REPOSITORIO_OBRAS) private readonly obras: RepositorioObras,
    @Inject(DIRETORIO_USUARIOS) diretorio: DiretorioUsuarios,
  ) {
    this.aplicacao = new ObraAplicacao(obras, diretorio);
  }

  @Get()
  listar(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.aplicacao.listar(usuario);
  }

  @Post()
  @Perfis("gestor", "administrador") // UC-OBR-01: perfis Gestor e Administrador (ERS)
  // O schema do OpenAPI sai do mesmo schema Zod usado na tela e no control.
  @ApiBody({ schema: z.toJSONSchema(esquemaObra, { io: "input" }) as object })
  async cadastrar(@Body() corpo: unknown, @UsuarioAtual() usuario: UsuarioAutenticado) {
    const resultado = await cadastrarObra(this.obras, usuario, corpo);
    switch (resultado.tipo) {
      case "Cadastrada":
        return resultado; // 201
      case "CamposInvalidos":
        throw new BadRequestException(resultado);
      case "NomeEmUso":
        throw new ConflictException(resultado);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(resultado);
    }
  }

  @Get(":codigo")
  async consultarPanorama(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const panorama = await this.aplicacao.consultarPanorama(usuario, codigo);
    if (!panorama) throw new NotFoundException({ tipo: "ObraNaoEncontrada" });
    return panorama;
  }

  @Get(":codigo/historico")
  async consultarHistorico(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const resultado = await this.aplicacao.consultarHistorico(usuario, codigo);
    switch (resultado.tipo) {
      case "Historico":
        return { registros: resultado.registros, nomes: resultado.nomes };
      case "ObraNaoEncontrada":
        throw new NotFoundException(resultado);
      case "SemPermissao":
        throw new ForbiddenException(resultado);
    }
  }

  @Patch(":codigo/situacao")
  @ApiBody({ schema: z.toJSONSchema(esquemaAlterarSituacao, { io: "input" }) as object })
  async alterarSituacao(
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada = esquemaAlterarSituacao.safeParse(corpo);
    if (!entrada.success) throw new BadRequestException(camposInvalidos(entrada.error));
    const { destino, justificativa, versao } = entrada.data;
    const resultado = await this.aplicacao.alterarSituacao(
      usuario,
      codigo,
      destino,
      justificativa,
      versao,
    );
    switch (resultado.tipo) {
      case "Transicionada":
        return resultado; // 200
      case "TransicaoNaoPermitida":
      case "SemResponsavelTecnico":
      case "JustificativaCurta":
        throw new UnprocessableEntityException(resultado);
      case "ObraNaoEncontrada":
        throw new NotFoundException(resultado);
      case "SemPermissao":
        throw new ForbiddenException(resultado);
      case "Conflito":
        throw new ConflictException(resultado);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(resultado);
    }
  }

  // UC-OBR-04 Alterar dados gerais: responsável técnico

  @Put(":codigo/dados-gerais")
  @ApiBody({ schema: z.toJSONSchema(esquemaCadastroObra, { io: "input" }) as object })
  async alterarDadosGerais(
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const versao = esquemaVersao.safeParse(corpo);
    if (!versao.success) throw new BadRequestException(camposInvalidos(versao.error));
    return responderDadosGerais(
      await this.aplicacao.alterarDadosGerais(usuario, codigo, corpo, versao.data.versao),
    );
  }

  @Put(":codigo/responsavel-tecnico")
  @ApiBody({ schema: z.toJSONSchema(esquemaResponsavelTecnico, { io: "input" }) as object })
  async definirResponsavelTecnico(
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada = esquemaResponsavelTecnico.safeParse(corpo);
    if (!entrada.success) throw new BadRequestException(camposInvalidos(entrada.error));
    const { profissionalId, versao } = entrada.data;
    return responderDadosGerais(
      await this.aplicacao.definirResponsavelTecnico(usuario, codigo, profissionalId, versao),
    );
  }

  // UC-OBR-06 Manter vínculos da obra (T-OBR-5)

  @Get(":codigo/vinculos")
  async consultarVinculos(
    @Param("codigo") codigo: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const resultado = await this.aplicacao.consultarVinculos(usuario, codigo);
    return "tipo" in resultado ? responderVinculos(resultado) : resultado;
  }

  @Get(":codigo/vinculos/usuarios")
  buscarUsuarios(
    @Param("codigo") codigo: string,
    @Query("texto") texto: string,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    return this.aplicacao.buscarUsuarios(usuario, codigo, texto ?? "");
  }

  @Post(":codigo/vinculos")
  @ApiBody({ schema: z.toJSONSchema(esquemaVincular, { io: "input" }) as object })
  async vincular(
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada = esquemaVincular.safeParse(corpo);
    if (!entrada.success) throw new BadRequestException(camposInvalidos(entrada.error));
    const { usuarioId, papel, versao } = entrada.data;
    return responderVinculos(
      await this.aplicacao.vincular(usuario, codigo, usuarioId, papel, versao),
    );
  }

  @Post(":codigo/vinculos/:vinculoId/revogacao")
  @ApiBody({ schema: z.toJSONSchema(esquemaVersao, { io: "input" }) as object })
  async revogar(
    @Param("codigo") codigo: string,
    @Param("vinculoId") vinculoId: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada = esquemaVersao.safeParse(corpo);
    if (!entrada.success) throw new BadRequestException(camposInvalidos(entrada.error));
    return responderVinculos(
      await this.aplicacao.revogar(usuario, codigo, vinculoId, entrada.data.versao),
    );
  }

  @Put(":codigo/gestor")
  @ApiBody({ schema: z.toJSONSchema(esquemaDesignarGestor, { io: "input" }) as object })
  async designarGestor(
    @Param("codigo") codigo: string,
    @Body() corpo: unknown,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    const entrada = esquemaDesignarGestor.safeParse(corpo);
    if (!entrada.success) throw new BadRequestException(camposInvalidos(entrada.error));
    const { usuarioId, versao } = entrada.data;
    return responderVinculos(
      await this.aplicacao.designarGestor(usuario, codigo, usuarioId, versao),
    );
  }
}

/** Resultado do UC-OBR-04 → resposta HTTP. */
function responderDadosGerais(resultado: ResultadoDadosGerais) {
  switch (resultado.tipo) {
    case "DadosAlterados":
    case "SemAlteracao":
      return resultado;
    case "CamposInvalidos":
      throw new BadRequestException(resultado);
    case "NomeEmUso":
      throw new ConflictException(resultado);
    case "ObraNaoEncontrada":
    case "ProfissionalNaoEncontrado":
    case "ProprietarioNaoEncontrado":
      throw new NotFoundException(resultado);
    case "SemPermissao":
      throw new ForbiddenException(resultado);
    case "Conflito":
      throw new ConflictException(resultado);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(resultado);
    default: // RF-OBR-18 (retirada) e RF-OBR-26 (obra encerrada)
      throw new UnprocessableEntityException(resultado);
  }
}

/** Resultado do UC-OBR-06 → resposta HTTP. */
function responderVinculos(resultado: ResultadoVinculos) {
  switch (resultado.tipo) {
    case "VinculosAlterados":
      return resultado; // 200/201
    case "ObraNaoEncontrada":
    case "UsuarioNaoEncontrado":
      throw new NotFoundException(resultado);
    case "SemPermissao":
      throw new ForbiddenException(resultado);
    case "Conflito":
      throw new ConflictException(resultado);
    case "FalhaAoGravar":
      throw new InternalServerErrorException(resultado);
    default: // regras do caso de uso: A1 a A4, conta inativa, obra encerrada
      throw new UnprocessableEntityException(resultado);
  }
}
