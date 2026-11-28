import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { Perfis, UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  consultarCadastros,
  manterCadastro,
  REPOSITORIO_PESSOAS,
  type RepositorioPessoas,
} from "../../control/manter-cadastros.ts";
import type { ComandoCadastro } from "../../entity/cadastros.ts";
import { z } from "zod";
const envelope = z.strictObject({ dados: z.unknown(), versao: z.number().optional() });
@Controller("api/pessoas")
@Perfis("gestor", "administrador")
export class PessoasController {
  constructor(@Inject(REPOSITORIO_PESSOAS) private readonly repo: RepositorioPessoas) {}
  @Get() async listar(@UsuarioAtual() u: UsuarioAutenticado) {
    const r = await consultarCadastros(this.repo, u);
    if (r.tipo !== "Consultado") throw new ForbiddenException(r);
    return r;
  }
  @Post(":tipo") criar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("tipo") tipo: string,
    @Body() corpo: unknown,
  ) {
    return this.salvar(u, tipo, corpo);
  }
  @Put(":tipo/:id") alterar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("tipo") tipo: string,
    @Param("id") id: string,
    @Body() corpo: unknown,
  ) {
    return this.salvar(u, tipo, corpo, id);
  }
  private async salvar(u: UsuarioAutenticado, tipo: string, corpo: unknown, id?: string) {
    if (tipo !== "pessoa" && tipo !== "equipe" && tipo !== "funcao")
      throw new BadRequestException({ tipo: "CamposInvalidos" });
    const v = envelope.safeParse(corpo);
    if (!v.success) throw new BadRequestException({ tipo: "CamposInvalidos" });
    const c: ComandoCadastro = {
      tipo,
      dados: v.data.dados,
      ...(id ? { id } : {}),
      ...(v.data.versao !== undefined ? { versao: v.data.versao } : {}),
    };
    const r = await manterCadastro(this.repo, u, c);
    switch (r.tipo) {
      case "Salvo":
        return r;
      case "AcessoNegado":
        throw new ForbiddenException(r);
      case "NaoEncontrado":
        throw new NotFoundException(r);
      case "Conflito":
      case "CpfDuplicado":
      case "FuncaoDuplicada":
        throw new ConflictException(r);
      case "FalhaAoGravar":
        throw new InternalServerErrorException(r);
      default:
        throw new BadRequestException(r);
    }
  }
}
