import {
  Inject,
  Injectable,
  Optional,
  Logger,
  type OnModuleInit,
  type OnModuleDestroy,
} from "@nestjs/common";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import {
  consultarOcorrencias,
  registrarOcorrencia,
  mudarSituacaoOcorrencia,
  reenviarImpactos,
  reprocessarPendencias,
} from "../../control/manter-ocorrencias.ts";
import { anexarEvidencia, obterEvidencia } from "../../control/manter-evidencias.ts";
import {
  REPOSITORIO_OCORRENCIAS,
  ARQUIVOS_EVIDENCIA,
  RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE,
  type ServicosOcorrencia,
  type RepositorioOcorrencias,
  type ArquivosEvidencia,
  type RecebimentoAlertasFinanceiros,
} from "../../control/contratos-ocorrencia.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import {
  CONSULTA_PLANEJAMENTO,
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
  REGISTRO_REFERENCIAS_ETAPA,
} from "../../control/fonte-planejamento.ts";
import { RECEBIMENTO_OCORRENCIAS_PESSOAS } from "../../control/fonte-pessoas.ts";
@Injectable()
export class OcorrenciasService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private processando = false;
  private readonly logger = new Logger(OcorrenciasService.name);
  onModuleInit() {
    this.timer = setInterval(() => {
      void this.reprocessar();
    }, 30000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async reprocessar() {
    if (this.processando) return;
    this.processando = true;
    try {
      await reprocessarPendencias(this.s);
    } catch {
      this.logger.warn("Repasses pendentes permanecem gravados para nova tentativa.");
    } finally {
      this.processando = false;
    }
  }
  reenviar(u: UsuarioAutenticado, obra: string, id: string) {
    return reenviarImpactos(this.s, u, obra, id);
  }

  private readonly s: ServicosOcorrencia;
  constructor(
    @Inject(REPOSITORIO_OCORRENCIAS) repo: RepositorioOcorrencias,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) obras: ServicosOcorrencia["obras"],
    @Inject(CONSULTA_PLANEJAMENTO) plano: ServicosOcorrencia["plano"],
    @Inject(RECEBIMENTO_CONTROLE_PLANEJAMENTO) planejamento: ServicosOcorrencia["planejamento"],
    @Inject(RECEBIMENTO_OCORRENCIAS_PESSOAS) pessoas: ServicosOcorrencia["pessoas"],
    @Inject(REGISTRO_REFERENCIAS_ETAPA) referencias: ServicosOcorrencia["referencias"],
    @Inject(ARQUIVOS_EVIDENCIA) private readonly arquivos: ArquivosEvidencia,
    @Optional()
    @Inject(RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE)
    financeiro?: RecebimentoAlertasFinanceiros,
  ) {
    this.s = { repo, obras, plano, planejamento, pessoas, referencias, financeiro };
  }
  listar(u: UsuarioAutenticado, obra: string) {
    return consultarOcorrencias(this.s, u, obra);
  }
  registrar(u: UsuarioAutenticado, obra: string, d: unknown) {
    return registrarOcorrencia(this.s, u, obra, d);
  }
  situacao(u: UsuarioAutenticado, obra: string, id: string, d: unknown) {
    return mudarSituacaoOcorrencia(this.s, u, obra, id, d);
  }
  anexar(
    u: UsuarioAutenticado,
    obra: string,
    id: string,
    chave: string,
    bytes: Uint8Array,
    mime: string,
  ) {
    return anexarEvidencia(this.s, this.arquivos, u, obra, id, chave, bytes, mime);
  }
  obter(u: UsuarioAutenticado, obra: string, id: string) {
    return obterEvidencia(this.s, this.arquivos, u, obra, id);
  }
}
