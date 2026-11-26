import { podeConsultarEtapas } from "../../control/permissoes-etapas.ts";
import { Injectable, Inject } from "@nestjs/common";
import { randomUUID, createHash } from "node:crypto";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { PrismaService } from "../../../servidor/prisma.service.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO } from "../../control/fonte-obras.ts";
import type {
  ServicosIntegracao,
  RecebimentoControlePlanejamento,
} from "../../control/contratos-integracao.ts";
import {
  REPOSITORIO_INTEGRACAO,
  type RepositorioIntegracao,
} from "../../control/contratos-integracao.ts";
import {
  REPOSITORIO_LINHAS_BASE,
  type RepositorioLinhasBase,
} from "../../control/repositorio-linhas-base.ts";
import {
  REPOSITORIO_EXECUCAO,
  type RepositorioExecucao,
} from "../../control/repositorio-execucao.ts";
import {
  consultarPlanoPublico,
  consultarReferenciasEapPublico,
  type ConsultaPlanejamento,
} from "../../control/consulta-publica.ts";
import { receberControle } from "../../control/receber-controle.ts";
import { consultarExecucao } from "../../control/manter-execucao.ts";

@Injectable()
export class IntegracaoPlanejamentoService
  implements RecebimentoControlePlanejamento, ConsultaPlanejamento
{
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REPOSITORIO_INTEGRACAO) private readonly repositorio: RepositorioIntegracao,
    @Inject(REPOSITORIO_LINHAS_BASE) private readonly linhas: RepositorioLinhasBase,
    @Inject(REPOSITORIO_EXECUCAO) private readonly execucao: RepositorioExecucao,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ServicosIntegracao["obras"],
  ) {}

  async preparar(usuario: UsuarioAutenticado, obra: string) {
    this.prisma.exigirTransacao();
    const c = await this.obras.consultarContexto(obra, usuario, true);
    if (!c || !podeConsultarEtapas(c))
      throw new Error("Integração de Controle recusada: AcessoNegado");
  }

  async receber(usuario: UsuarioAutenticado, evento: unknown) {
    this.prisma.exigirTransacao();
    const r = await receberControle(
      {
        repositorio: this.repositorio,
        obras: this.obras,
        gerarId: randomUUID,
        agora: () => new Date().toISOString(),
        imprimir: (e, autorId) =>
          createHash("sha256")
            .update(JSON.stringify({ evento: e, autorId }))
            .digest("hex"),
      },
      usuario,
      evento,
    );
    if (r.tipo !== "Recebido" && r.tipo !== "Repetido")
      throw new Error(`Integração de Controle recusada: ${r.tipo}`, { cause: r });
    return r.resultado;
  }

  consultarPlano(usuario: UsuarioAutenticado, obra: string, linhaId?: string) {
    return consultarPlanoPublico(this.obras, this.linhas, usuario, obra, linhaId);
  }

  consultarReferenciasEap(usuario: UsuarioAutenticado, obra: string) {
    return consultarReferenciasEapPublico(this.obras, this.linhas, usuario, obra);
  }

  async consultarIndicadores(usuario: UsuarioAutenticado, obra: string) {
    const r = await consultarExecucao(
      {
        repositorio: this.execucao,
        obras: this.obras,
        gerarId: randomUUID,
        agora: () => new Date().toISOString(),
        hoje: () =>
          new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Fortaleza",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date()),
      },
      usuario,
      obra,
    );
    if (r.tipo === "ExecucaoConsultada" || r.tipo === "ResumoExecucao")
      return { tipo: "IndicadoresDisponibilizados" as const, ...r.indicadores };
    return r;
  }
}
