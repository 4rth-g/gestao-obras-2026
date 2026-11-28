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
import { MedicoesService } from "./medicoes.service.ts";
function responder<T extends { tipo: string }>(r: T) {
  if (["MedicoesConsultadas", "MedicaoSolicitada", "EvidenciaPreparada"].includes(r.tipo)) return r;
  if (r.tipo === "AcessoNegado") throw new ForbiddenException(r);
  if (
    ["ObraEncerrada", "ChaveReutilizada", "AtividadeCancelada", "SolicitacaoConfirmada"].includes(
      r.tipo,
    )
  )
    throw new ConflictException(r);
  if (r.tipo === "ComprasIndisponivel") throw new ServiceUnavailableException(r);
  if (r.tipo.startsWith("Falha")) throw new InternalServerErrorException(r);
  throw new BadRequestException(r);
}
@Controller("api/controle/obras/:obra/medicoes")
export class MedicoesController {
  constructor(private readonly s: MedicoesService) {}
  @Get() async listar(@UsuarioAtual() u: UsuarioAutenticado, @Param("obra") obra: string) {
    return responder(await this.s.listar(u, obra));
  }
  @Post() async solicitar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Body() d: unknown,
  ) {
    return responder(await this.s.solicitar(u, obra, d));
  }
  @Post("preparacoes/:preparacao/evidencias")
  @UseInterceptors(FileInterceptor("arquivo"))
  async preparar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Param("obra") obra: string,
    @Param("preparacao") preparacao: string,
    @Body("chaveComando") chave: string,
    @UploadedFile() arquivo?: { buffer: Buffer; mimetype: string },
  ) {
    if (!arquivo?.buffer) throw new BadRequestException({ tipo: "EvidenciaInvalida" });
    return responder(
      await this.s.preparar(u, obra, preparacao, chave, arquivo.buffer, arquivo.mimetype),
    );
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
