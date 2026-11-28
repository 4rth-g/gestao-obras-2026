import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  UploadedFile,
  UseInterceptors,
  StreamableFile,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { OcorrenciasService } from "./ocorrencias.service.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (
    [
      "OcorrenciasConsultadas",
      "OcorrenciaRegistrada",
      "SituacaoAlterada",
      "EvidenciaAnexada",
      "RepassesConsultados",
    ].includes(r.tipo)
  )
    return r;
  if (r.tipo === "AcessoNegado") throw new ForbiddenException(r);
  if (r.tipo === "NaoEncontrada") throw new NotFoundException(r);
  if (["ObraEncerrada", "Conflito", "ChaveReutilizada", "AtividadeCancelada"].includes(r.tipo))
    throw new ConflictException(r);
  if (r.tipo === "IntegracaoFinanceiraIndisponivel") throw new ServiceUnavailableException(r);
  if (r.tipo.startsWith("Falha")) throw new InternalServerErrorException(r);
  throw new BadRequestException(r);
}
@Controller("api/controle/obras/:obra/ocorrencias")
export class OcorrenciasController {
  constructor(private readonly s: OcorrenciasService) {}
  @Get() async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("obra") obra: string) {
    return responder(await this.s.listar(u, obra));
  }
  @Post() async registrar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Body() d: unknown,
  ) {
    return responder(await this.s.registrar(u, obra, d));
  }
  @Post(":id/repasses") async reenviar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("id") id: string,
  ) {
    return responder(await this.s.reenviar(u, obra, id));
  }
  @Post(":id/situacao") async situacao(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("id") id: string,
    @Body() d: unknown,
  ) {
    return responder(await this.s.situacao(u, obra, id, d));
  }
  @Post(":id/evidencias") @UseInterceptors(FileInterceptor("arquivo")) async anexar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("id") id: string,
    @Body("chaveComando") chave: string,
    @UploadedFile() arquivo?: { buffer: Buffer; mimetype: string },
  ) {
    if (!arquivo?.buffer) throw new BadRequestException({ tipo: "EvidenciaInvalida" });
    return responder(await this.s.anexar(u, obra, id, chave, arquivo.buffer, arquivo.mimetype));
  }
  @Get("evidencias/:id") async obter(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("id") id: string,
  ) {
    const e = await this.s.obter(u, obra, id);
    if (!e) throw new NotFoundException();
    return new StreamableFile(Buffer.from(e.bytes), {
      type: e.mime,
      disposition: `attachment; filename="evidencia-${id}.${e.mime === "application/pdf" ? "pdf" : "imagem"}"`,
    });
  }
}
