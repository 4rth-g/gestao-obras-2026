import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  Medicao as Linha,
  ArquivoMedicaoPreparado as Preparado,
} from "../../servidor/prisma/gerado/client.ts";
import type { RepositorioMedicoes } from "../control/contratos-medicao.ts";
import type {
  ArquivoMedicao,
  DadosSolicitacaoMedicao,
  EvidenciaMedicao,
  Medicao,
} from "../entity/medicao.ts";
import { CATEGORIAS_CUSTO_MEDICAO } from "../entity/medicao.ts";

function converter(m: Linha): Medicao {
  const categoria = CATEGORIAS_CUSTO_MEDICAO.find((c) => c === m.categoria);
  const situacao = (
    ["Aguardando decisão", "Aprovada", "Reprovada", "Complementação solicitada"] as const
  ).find((s) => s === m.situacao);
  if (!categoria || !situacao) throw new Error("Medição inválida");
  return {
    id: m.id,
    codigo: m.codigo,
    obra: m.obraCodigo,
    atividadeId: m.atividadeId,
    valorCentavos: Number(m.valor.toFixed(2).replace(".", "")),
    categoria,
    situacao,
    pedidoId: m.pedidoId ?? undefined,
    solicitanteId: m.solicitanteId,
    versao: m.versao,
    solicitadaEm: m.solicitadaEm.toISOString(),
    chaveComando: m.chaveComando,
    impressao: m.impressao,
  };
}
function preparado(e: Preparado): ArquivoMedicao {
  if (e.tipo !== "Foto" && e.tipo !== "Documento") throw new Error("Tipo inválido");
  return {
    id: e.id,
    preparacaoId: e.preparacaoId,
    obra: e.obraCodigo,
    autorId: e.autorId,
    chaveComando: e.chaveComando,
    repositorio: e.repositorio,
    chave: e.chave,
    tipo: e.tipo,
    mime: e.mime,
    tamanho: Number(e.tamanho),
    hash: e.hash,
  };
}
@Injectable()
export class RepositorioMedicoesPrisma implements RepositorioMedicoes {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 60000);
  }
  imprimir(s: string) {
    return createHash("sha256").update(s).digest("hex");
  }
  async comando(chaveComando: string) {
    const m = await this.prisma.executor.medicao.findUnique({ where: { chaveComando } });
    return m ? converter(m) : undefined;
  }
  async listar(obraCodigo: string) {
    return (
      await this.prisma.executor.medicao.findMany({
        where: { obraCodigo },
        orderBy: [{ solicitadaEm: "desc" }, { id: "asc" }],
      })
    ).map(converter);
  }
  async preparados(obraCodigo: string, preparacaoId: string, autorId: string) {
    return (
      await this.prisma.executor.arquivoMedicaoPreparado.findMany({
        where: { obraCodigo, preparacaoId, autorId },
        orderBy: { id: "asc" },
      })
    ).map(preparado);
  }
  async arquivoComando(chaveComando: string) {
    const e = await this.prisma.executor.arquivoMedicaoPreparado.findUnique({
      where: { chaveComando },
    });
    return e ? preparado(e) : undefined;
  }
  async preparar(e: ArquivoMedicao) {
    const { obra, ...d } = e;
    await this.prisma.executor.arquivoMedicaoPreparado.create({
      data: { ...d, obraCodigo: obra, tamanho: BigInt(e.tamanho) },
    });
  }
  async inserir(
    obraCodigo: string,
    solicitanteId: string,
    d: DadosSolicitacaoMedicao,
    impressao: string,
  ) {
    const ano = Number(
      new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric" }).format(
        new Date(),
      ),
    );
    const seq = await this.prisma.executor.sequenciaMedicao.upsert({
      where: { ano },
      create: { ano, ultimo: 1 },
      update: { ultimo: { increment: 1 } },
    });
    return converter(
      await this.prisma.executor.medicao.create({
        data: {
          codigo: `MED-${ano}-${String(seq.ultimo).padStart(3, "0")}`,
          obraCodigo,
          solicitanteId,
          atividadeId: d.atividadeId,
          categoria: d.categoria,
          pedidoId: d.pedidoId ?? null,
          valor: `${Math.floor(d.valorCentavos / 100)}.${String(d.valorCentavos % 100).padStart(2, "0")}`,
          chaveComando: d.chaveComando,
          impressao,
        },
      }),
    );
  }
  async vincular(m: Medicao, arquivos: ArquivoMedicao[]) {
    for (const e of arquivos) {
      const { obra: _o, preparacaoId: _p, ...d } = e;
      void _o;
      void _p;
      await this.prisma.executor.evidencia.create({
        data: { ...d, medicaoId: m.id, tamanho: BigInt(e.tamanho) },
      });
    }
  }
  async evidencias(obraCodigo: string): Promise<EvidenciaMedicao[]> {
    return (
      await this.prisma.executor.evidencia.findMany({
        where: { medicao: { obraCodigo } },
        orderBy: { id: "asc" },
      })
    ).map((e) => {
      if (!e.medicaoId || (e.tipo !== "Foto" && e.tipo !== "Documento"))
        throw new Error("Evidência inválida");
      return {
        id: e.id,
        medicaoId: e.medicaoId,
        autorId: e.autorId,
        chaveComando: e.chaveComando,
        repositorio: e.repositorio,
        chave: e.chave,
        tipo: e.tipo,
        mime: e.mime,
        tamanho: Number(e.tamanho),
        hash: e.hash,
      };
    });
  }
}
