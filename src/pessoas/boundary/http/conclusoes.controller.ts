import {
  Controller,
  Get,
  Post,
  Param,
  Inject,
  ForbiddenException,
  ConflictException,
  InternalServerErrorException,
  ParseUUIDPipe,
} from "@nestjs/common";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  REPOSITORIO_CONCLUSAO_PESSOAS,
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_CUSTOS,
  consultarConclusoes,
  concluirAlocacao,
  type ServicosConclusaoPessoas,
} from "../../control/concluir-alocacao.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (r.tipo === "Sucesso") return r;
  if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
  if (r.tipo.startsWith("Falha")) throw new InternalServerErrorException(r);
  throw new ConflictException(r);
}
@Controller("api/pessoas/obras/:obra/conclusoes")
export class ConclusoesController {
  private readonly s: ServicosConclusaoPessoas;
  constructor(
    @Inject(REPOSITORIO_CONCLUSAO_PESSOAS) repo: ServicosConclusaoPessoas["repo"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosConclusaoPessoas["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosConclusaoPessoas["plano"],
    @Inject(REGISTRO_CUSTOS) custos: ServicosConclusaoPessoas["custos"],
  ) {
    this.s = { repo, obras, plano, custos };
  }
  @Get() async listar(@Param("obra") obra: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return responder(await consultarConclusoes(this.s, u, obra));
  }
  @Post(":id") async concluir(
    @Param("obra") obra: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return responder(await concluirAlocacao(this.s, u, obra, id));
  }
}
