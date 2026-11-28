import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import {
  CONSULTA_OBRAS_PLANEJAMENTO,
  receberAlertaControle,
  type AlertaControle,
  type RecebimentoAlertasFinanceiros,
} from "../control/alertas-controle.ts";
import type { ConsultaObrasPlanejamento } from "../control/fonte-obras.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
@Injectable()
export class AlertasControlePrisma implements RecebimentoAlertasFinanceiros {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONSULTA_OBRAS_PLANEJAMENTO) private readonly obras: ConsultaObrasPlanejamento,
  ) {}
  receber(u: UsuarioAutenticado, e: AlertaControle) {
    return receberAlertaControle(
      {
        exigirTransacao: () => this.prisma.exigirTransacao(),
        salvar: (evento) => this.salvar(evento),
      },
      this.obras,
      u,
      e,
    );
  }
  private async salvar(e: AlertaControle) {
    const db = this.prisma.executor;
    const impressao = createHash("sha256").update(JSON.stringify(e)).digest("hex");
    await db.$executeRaw`INSERT INTO alerta_financeiro_controle
      (ocorrencia_id,obra_codigo,chave_origem,estimativa_centavos,mensagem,impressao)
      VALUES (${e.ocorrenciaId}::uuid,${e.obra},${e.chaveOrigem},${BigInt(e.estimativaCentavos)},${e.mensagem},${impressao})
      ON CONFLICT DO NOTHING`;
    const registros = await db.$queryRaw<{ impressao: string }[]>`
      SELECT impressao FROM alerta_financeiro_controle WHERE ocorrencia_id=${e.ocorrenciaId}::uuid`;
    if (registros[0]?.impressao !== impressao)
      throw new Error("Chave de alerta reutilizada com outro conteúdo");
  }
}
