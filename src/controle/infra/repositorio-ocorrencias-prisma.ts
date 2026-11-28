import { Injectable } from "@nestjs/common";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { Prisma } from "../../servidor/prisma/gerado/client.ts";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  Ocorrencia as Linha,
  Evidencia as LinhaEvidencia,
} from "../../servidor/prisma/gerado/client.ts";
import {
  esquemaOcorrencia,
  type DadosOcorrencia,
  type Ocorrencia,
  type EvidenciaOcorrencia,
  SITUACOES_OCORRENCIA,
} from "../entity/ocorrencia.ts";
import type {
  RepositorioOcorrencias,
  EntregaOcorrencia,
  DestinoOcorrencia,
} from "../control/contratos-ocorrencia.ts";
function converter(a: Linha): Ocorrencia {
  const d = esquemaOcorrencia.parse({
    chaveComando: a.chaveComando,
    etapaId: a.etapaId ?? undefined,
    atividadeId: a.atividadeId ?? undefined,
    corrigeId: a.corrigeId ?? undefined,
    categoria: a.categoria,
    gravidade: a.gravidade,
    descricao: a.descricao,
    impactoDias: a.impactoDias,
    impactoCentavos: Number(a.impactoCusto.toFixed(2).replace(".", "")),
    indisponibilidadePessoal: a.indisponibilidadePessoal,
  });
  const situacao = SITUACOES_OCORRENCIA.find((s) => s === a.situacao);
  if (!situacao) throw new Error("Situação desconhecida");
  return {
    ...d,
    id: a.id,
    codigo: a.codigo,
    obra: a.obraCodigo,
    autorId: a.autorId,
    registradaEm: a.registradaEm.toISOString(),
    dataReferencia: a.dataReferencia.toISOString().slice(0, 10),
    situacao,
    versao: a.versao,
    impressao: a.impressao,
  };
}
function evidencia(a: LinhaEvidencia): EvidenciaOcorrencia {
  if (!a.ocorrenciaId || (a.tipo !== "Foto" && a.tipo !== "Documento"))
    throw new Error("Proprietário/tipo inválido");
  return {
    ...a,
    ocorrenciaId: a.ocorrenciaId,
    tipo: a.tipo,
    tamanho: Number(a.tamanho),
    registradaEm: a.registradaEm.toISOString(),
  };
}
@Injectable()
export class RepositorioOcorrenciasPrisma implements RepositorioOcorrencias {
  constructor(private readonly prisma: PrismaService) {}
  private entrega(e: {
    id: string;
    ocorrenciaId: string;
    obraCodigo: string;
    destino: string;
    usuario: unknown;
    evento: unknown;
    tentativas: number;
    entregue: boolean;
  }): EntregaOcorrencia {
    return {
      id: e.id,
      ocorrenciaId: e.ocorrenciaId,
      obra: e.obraCodigo,
      destino: e.destino as DestinoOcorrencia,
      usuario: e.usuario as UsuarioAutenticado,
      evento: e.evento,
      tentativas: e.tentativas,
      entregue: e.entregue,
    };
  }
  async entregas(obraCodigo: string) {
    return (
      await this.prisma.executor.entregaOcorrencia.findMany({
        where: { obraCodigo },
        orderBy: { id: "asc" },
      })
    ).map((e) => this.entrega(e));
  }
  async pendentes() {
    return (
      await this.prisma.executor.entregaOcorrencia.findMany({
        where: { entregue: false, proximaTentativa: { lte: new Date() } },
        orderBy: { proximaTentativa: "asc" },
        take: 20,
      })
    ).map((e) => this.entrega(e));
  }
  async agendar(
    ocorrenciaId: string,
    obraCodigo: string,
    destino: DestinoOcorrencia,
    usuario: UsuarioAutenticado,
    evento: unknown,
  ) {
    return this.entrega(
      await this.prisma.executor.entregaOcorrencia.create({
        data: {
          ocorrenciaId,
          obraCodigo,
          destino,
          usuario: {
            id: usuario.id,
            perfis: [...usuario.perfis],
            nome: "Autor da ocorrência",
            email: null,
          } as Prisma.InputJsonValue,
          evento: JSON.parse(JSON.stringify(evento)) as Prisma.InputJsonValue,
        },
      }),
    );
  }
  async entregue(id: string) {
    await this.prisma.executor.entregaOcorrencia.update({
      where: { id },
      data: { entregue: true, tentativas: { increment: 1 } },
    });
  }
  async adiar(id: string) {
    await this.prisma.executor.entregaOcorrencia.update({
      where: { id },
      data: { tentativas: { increment: 1 }, proximaTentativa: new Date(Date.now() + 30000) },
    });
  }
  async tentar<T>(f: () => Promise<T>) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.$executeRawUnsafe("SAVEPOINT repasse_ocorrencia");
    try {
      const r = await f();
      await this.prisma.executor.$executeRawUnsafe("RELEASE SAVEPOINT repasse_ocorrencia");
      return r;
    } catch (e) {
      await this.prisma.executor.$executeRawUnsafe("ROLLBACK TO SAVEPOINT repasse_ocorrencia");
      await this.prisma.executor.$executeRawUnsafe("RELEASE SAVEPOINT repasse_ocorrencia");
      throw e;
    }
  }
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 30000);
  }
  imprimir(v: string) {
    return createHash("sha256").update(v).digest("hex");
  }
  agora() {
    return new Date().toISOString();
  }
  hoje() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Fortaleza",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }
  async listar(obraCodigo: string) {
    return (
      await this.prisma.executor.ocorrencia.findMany({
        where: { obraCodigo },
        orderBy: [{ registradaEm: "desc" }, { id: "desc" }],
      })
    ).map(converter);
  }
  async comando(chaveComando: string) {
    const a = await this.prisma.executor.ocorrencia.findUnique({ where: { chaveComando } });
    return a ? converter(a) : undefined;
  }
  async inserir(obraCodigo: string, autorId: string, d: DadosOcorrencia, impressao: string) {
    const dataReferencia = this.hoje(),
      ano = Number(dataReferencia.slice(0, 4));
    const b = this.prisma.executor;
    const seq = await b.sequenciaOcorrencia.upsert({
      where: { ano },
      create: { ano, ultimo: 1 },
      update: { ultimo: { increment: 1 } },
    });
    const a = await b.ocorrencia.create({
      data: {
        codigo: `OC-${ano}-${String(seq.ultimo).padStart(3, "0")}`,
        obraCodigo,
        autorId,
        etapaId: d.etapaId ?? null,
        atividadeId: d.atividadeId ?? null,
        corrigeId: d.corrigeId ?? null,
        categoria: d.categoria,
        gravidade: d.gravidade,
        descricao: d.descricao,
        impactoDias: d.impactoDias,
        impactoCusto: `${Math.floor(d.impactoCentavos / 100)}.${String(d.impactoCentavos % 100).padStart(2, "0")}`,
        indisponibilidadePessoal: d.indisponibilidadePessoal,
        chaveComando: d.chaveComando,
        impressao,
        dataReferencia: new Date(`${dataReferencia}T00:00:00Z`),
      },
    });
    await b.historicoOcorrencia.create({
      data: { ocorrenciaId: a.id, versao: 1, situacao: "Aberta", autorId },
    });
    return converter(a);
  }
  async mudar(o: Ocorrencia, situacao: Ocorrencia["situacao"], autorId: string) {
    const b = this.prisma.executor;
    const r = await b.ocorrencia.updateMany({
      where: { id: o.id, obraCodigo: o.obra, versao: o.versao },
      data: { situacao, versao: { increment: 1 } },
    });
    if (r.count !== 1) throw new Error("Conflito");
    await b.historicoOcorrencia.create({
      data: { ocorrenciaId: o.id, versao: o.versao + 1, situacao, autorId },
    });
  }
  async historico(obraCodigo: string) {
    return (
      await this.prisma.executor.historicoOcorrencia.findMany({
        where: { ocorrencia: { obraCodigo } },
        orderBy: [{ instante: "desc" }, { id: "asc" }],
      })
    ).map((h) => ({ ...h, instante: h.instante.toISOString() }));
  }
  async evidencias(obraCodigo: string) {
    return (
      await this.prisma.executor.evidencia.findMany({
        where: { ocorrencia: { obraCodigo } },
        orderBy: { registradaEm: "asc" },
      })
    ).map(evidencia);
  }
  async anexar(d: Omit<EvidenciaOcorrencia, "registradaEm">) {
    return evidencia(
      await this.prisma.executor.evidencia.create({ data: { ...d, tamanho: BigInt(d.tamanho) } }),
    );
  }
}
