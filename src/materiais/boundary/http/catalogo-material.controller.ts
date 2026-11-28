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
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import {
  manterMaterial,
  manterOpcaoCatalogo,
  podeManterCatalogo,
  REPOSITORIO_CATALOGO_MATERIAL,
  CONSULTA_IDENTIDADE_ATUAL,
  REFERENCIAS_MATERIAIS_COMPRAS,
  type RepositorioCatalogoMaterial,
  type ConsultaIdentidadeAtual,
  type ReferenciasMateriaisCompras,
} from "../../control/manter-catalogo.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (r.tipo === "Sucesso") return r;
  if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
  if (r.tipo === "NaoEncontrado") throw new NotFoundException(r);
  if (r.tipo === "CamposInvalidos" || r.tipo === "OpcaoInvalida") throw new BadRequestException(r);
  if (r.tipo === "FalhaAoGravar") throw new InternalServerErrorException(r);
  throw new ConflictException(r);
}
@Perfis("gestor", "administrador")
@Controller("api/materiais/catalogo")
export class CatalogoMaterialController {
  constructor(
    @Inject(REPOSITORIO_CATALOGO_MATERIAL) private readonly repo: RepositorioCatalogoMaterial,
    @Inject(CONSULTA_IDENTIDADE_ATUAL) private readonly identidade: ConsultaIdentidadeAtual,
    @Inject(REFERENCIAS_MATERIAIS_COMPRAS) private readonly compras: ReferenciasMateriaisCompras,
  ) {}
  @Get("gestao") async listar(@UsuarioAtual() u: UsuarioAutenticado) {
    if (!(await podeManterCatalogo(this.identidade, u))) throw new ForbiddenException();
    return {
      materiais: await this.repo.listar(),
      ...(await this.repo.opcoes()),
      historico: await this.repo.historico(),
    };
  }
  @Post() async criar(@UsuarioAtual() u: UsuarioAutenticado, @Body() d: unknown) {
    return responder(
      await manterMaterial(this.repo, this.identidade, u, d, undefined, this.compras),
    );
  }
  @Put(":id") async alterar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() d: unknown,
  ) {
    return responder(await manterMaterial(this.repo, this.identidade, u, d, id, this.compras));
  }
  @Post("unidades") async unidade(@UsuarioAtual() u: UsuarioAutenticado, @Body() d: unknown) {
    return responder(await manterOpcaoCatalogo(this.repo, this.identidade, u, "Unidade", d));
  }
  @Post("categorias") async categoria(@UsuarioAtual() u: UsuarioAutenticado, @Body() d: unknown) {
    return responder(await manterOpcaoCatalogo(this.repo, this.identidade, u, "Categoria", d));
  }
}
