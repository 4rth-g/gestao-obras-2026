import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Inject,
  UploadedFile,
  UseInterceptors,
  StreamableFile,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  ParseUUIDPipe,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { UsuarioAtual } from "../../../servidor/autenticacao/decoradores.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { REPOSITORIO_MEDICOES } from "../../control/contratos-medicao.ts";
import { REPOSITORIO_OCORRENCIAS, ARQUIVOS_EVIDENCIA } from "../../control/contratos-ocorrencia.ts";
import {
  REPOSITORIO_OPERACIONAL,
  CONSULTA_OBRAS_PLANEJAMENTO,
  CONSULTA_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
  CUSTOS_MEDICAO,
  CONSULTA_TRANSPORTADORES,
  decidirMedicao,
  complementarMedicao,
  consultarPainel,
  registrarResiduo,
  mudarResiduo,
  anexarResiduo,
  obterEvidenciaResiduo,
  type ServicosOperacionais,
} from "../../control/operacoes.ts";
function responder<
  T extends {
    tipo: string;
  },
>(r: T) {
  if (r.tipo === "Sucesso") return r;
  if (r.tipo === "SemPermissao") throw new ForbiddenException(r);
  if (r.tipo.startsWith("Falha")) throw new InternalServerErrorException(r);
  if (r.tipo === "CamposInvalidos" || r.tipo.endsWith("Invalido")) throw new BadRequestException(r);
  throw new ConflictException(r);
}
@Controller("api/controle/obras/:obra/operacional")
export class OperacoesController {
  private readonly s: ServicosOperacionais;
  constructor(
    @Inject(REPOSITORIO_OPERACIONAL)
    repo: ServicosOperacionais["repo"],
    @Inject(REPOSITORIO_MEDICOES)
    medicoes: ServicosOperacionais["medicoes"],
    @Inject(REPOSITORIO_OCORRENCIAS)
    ocorrencias: ServicosOperacionais["ocorrencias"],
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO)
    obras: ServicosOperacionais["obras"],
    @Inject(CONSULTA_PLANEJAMENTO)
    plano: ServicosOperacionais["plano"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA)
    referencias: ServicosOperacionais["referencias"],
    @Inject(RECEBIMENTO_CONTROLE_PLANEJAMENTO)
    planejamento: ServicosOperacionais["planejamento"],
    @Inject(CUSTOS_MEDICAO)
    custos: ServicosOperacionais["custos"],
    @Inject(CONSULTA_TRANSPORTADORES)
    transportadores: ServicosOperacionais["transportadores"],
    @Inject(ARQUIVOS_EVIDENCIA)
    arquivos: ServicosOperacionais["arquivos"],
  ) {
    this.s = {
      repo,
      medicoes,
      ocorrencias,
      obras,
      plano,
      referencias,
      planejamento,
      custos,
      transportadores,
      arquivos,
    };
  }
  @Get("transportadores")
  async transportadores(
    @Param("obra")
    obra: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
  ) {
    const p = await consultarPainel(this.s, u, obra);
    if (p.tipo !== "Sucesso" || p.resumido || !p.podeRegistrar) throw new ForbiddenException();
    return this.s.transportadores.listar();
  }
  @Post("medicoes/:id/decisao")
  async decidir(
    @Param("obra")
    obra: string,
    @Param("id", ParseUUIDPipe)
    id: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
    @Body()
    d: unknown,
  ) {
    return responder(await decidirMedicao(this.s, u, obra, id, d));
  }
  @Post("medicoes/:id/complementacao")
  async complementar(
    @Param("obra")
    obra: string,
    @Param("id", ParseUUIDPipe)
    id: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
    @Body()
    d: unknown,
  ) {
    return responder(await complementarMedicao(this.s, u, obra, id, d));
  }
  @Post("residuos")
  @UseInterceptors(FileInterceptor("arquivo"))
  async registrar(
    @Param("obra")
    obra: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
    @Body("dados")
    dados: string,
    @UploadedFile()
    a?: {
      buffer: Buffer;
      mimetype: string;
    },
  ) {
    let d: unknown;
    try {
      d = JSON.parse(dados);
    } catch {
      throw new BadRequestException();
    }
    return responder(
      await registrarResiduo(
        this.s,
        u,
        obra,
        d,
        a ? { bytes: a.buffer, mime: a.mimetype } : undefined,
      ),
    );
  }
  @Post("residuos/:id/situacao")
  async situacao(
    @Param("obra")
    obra: string,
    @Param("id", ParseUUIDPipe)
    id: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
    @Body()
    d: unknown,
  ) {
    return responder(await mudarResiduo(this.s, u, obra, id, d));
  }
  @Post("residuos/:id/evidencias")
  @UseInterceptors(FileInterceptor("arquivo"))
  async anexar(
    @Param("obra")
    obra: string,
    @Param("id", ParseUUIDPipe)
    id: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
    @Body("chaveComando")
    chave: string,
    @UploadedFile()
    a?: {
      buffer: Buffer;
      mimetype: string;
    },
  ) {
    if (!a) throw new BadRequestException();
    return responder(
      await anexarResiduo(this.s, u, obra, id, chave, { bytes: a.buffer, mime: a.mimetype }),
    );
  }
  @Get("evidencias/:id")
  async obter(
    @Param("obra")
    obra: string,
    @Param("id", ParseUUIDPipe)
    id: string,
    @UsuarioAtual()
    u: UsuarioAutenticado,
  ) {
    const e = await obterEvidenciaResiduo(this.s, u, obra, id);
    if (!e) throw new NotFoundException();
    return new StreamableFile(Buffer.from(e.bytes), {
      type: e.mime,
      disposition: `attachment; filename="evidencia-${id}"`,
    });
  }
}
