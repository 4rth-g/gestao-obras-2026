import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioOperacional } from "../control/operacoes.ts";
import type { Residuo, EvidenciaResiduo } from "../entity/operacoes.ts";
@Injectable()
export class RepositorioOperacionalPrisma implements RepositorioOperacional {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 60000);
  }
  hoje() {
    return dataDeHoje();
  }
  imprimir(d: unknown) {
    return createHash("sha256").update(JSON.stringify(d)).digest("hex");
  }
  async comando(chave: string) {
    return (
      await this.prisma.executor.$queryRaw<
        { id: string; impressao: string }[]
      >`SELECT medicao_id::text AS id,impressao FROM historico_decisao_medicao WHERE chave_comando=${chave}::uuid`
    )[0];
  }
  async decidir(
    obra: string,
    id: string,
    autor: string,
    chave: string,
    impressao: string,
    versao: number,
    situacao: string,
    motivo: string,
    ocorrenciaId?: string,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const n = await db.medicao.updateMany({
      where: { id, obraCodigo: obra, versao },
      data: { situacao, versao: { increment: 1 } },
    });
    if (n.count !== 1) throw new Error("Medição alterada");
    await db.$executeRaw`INSERT INTO historico_decisao_medicao(obra_codigo,medicao_id,versao,situacao,justificativa,autor_id,chave_comando,impressao,ocorrencia_id) VALUES(${obra},${id}::uuid,${versao + 1},${situacao},${motivo},${autor}::uuid,${chave}::uuid,${impressao},${ocorrenciaId ?? null}::uuid)`;
  }
  historicoMedicoes(obra: string) {
    return this.prisma.executor.$queryRaw<
      Awaited<ReturnType<RepositorioOperacional["historicoMedicoes"]>>
    >`SELECT id::text,medicao_id::text AS "medicaoId",situacao,justificativa,autor_id::text AS "autorId",instante::text,ocorrencia_id::text AS "ocorrenciaId" FROM historico_decisao_medicao WHERE obra_codigo=${obra} ORDER BY instante,id`;
  }
  residuos(obra: string) {
    return this.prisma.executor.$queryRaw<
      Residuo[]
    >`SELECT id::text,codigo,obra_codigo AS "obraCodigo",classe,atividade_id::text AS "atividadeId",etapa_id::text AS "etapaId",quantidade::text,unidade,destinacao,transporte_externo AS "transporteExterno",transportador_id::text AS "transportadorId",situacao,versao,autor_id::text AS "autorId",chave_comando::text AS "chaveComando",impressao,registrado_em::text AS "registradoEm" FROM residuo WHERE obra_codigo=${obra} ORDER BY registrado_em,id`;
  }
  async residuoComando(chave: string) {
    const rows = await this.prisma.executor.$queryRaw<
      { obra: string }[]
    >`SELECT obra_codigo AS obra FROM residuo WHERE chave_comando=${chave}::uuid`;
    return rows[0]
      ? (await this.residuos(rows[0].obra)).find((r) => r.chaveComando === chave)
      : undefined;
  }
  async inserirResiduo(
    obra: string,
    autor: string,
    d: Parameters<RepositorioOperacional["inserirResiduo"]>[2],
    impressao: string,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor,
      ano = Number(this.hoje().slice(0, 4));
    const seq = (
      await db.$queryRaw<
        { ultimo: number }[]
      >`INSERT INTO sequencia_residuo(ano,ultimo) VALUES(${ano},1) ON CONFLICT(ano) DO UPDATE SET ultimo=sequencia_residuo.ultimo+1 RETURNING ultimo`
    )[0]!;
    const codigo = `RES-${ano}-${String(seq.ultimo).padStart(3, "0")}`;
    const linha = (
      await db.$queryRaw<
        { id: string }[]
      >`INSERT INTO residuo(codigo,obra_codigo,classe,atividade_id,etapa_id,quantidade,unidade,destinacao,transporte_externo,transportador_id,autor_id,chave_comando,impressao) VALUES(${codigo},${obra},${d.classe},${d.atividadeId ?? null}::uuid,${d.etapaId ?? null}::uuid,${d.quantidade}::numeric,${d.unidade},${d.destinacao},${d.transporteExterno},${d.transportadorId ?? null}::uuid,${autor}::uuid,${d.chaveComando}::uuid,${impressao}) RETURNING id::text`
    )[0]!;
    await db.$executeRaw`INSERT INTO historico_residuo(residuo_id,versao,situacao,autor_id) VALUES(${linha.id}::uuid,1,'Aguardando coleta',${autor}::uuid)`;
    return (await this.residuos(obra)).find((r) => r.id === linha.id)!;
  }
  async situacaoResiduo(r: Residuo, autor: string, situacao: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const n =
      await db.$executeRaw`UPDATE residuo SET situacao=${situacao},versao=versao+1 WHERE id=${r.id}::uuid AND versao=${r.versao}`;
    if (n !== 1) throw new Error("Resíduo alterado");
    await db.$executeRaw`INSERT INTO historico_residuo(residuo_id,versao,situacao,autor_id) VALUES(${r.id}::uuid,${r.versao + 1},${situacao},${autor}::uuid)`;
  }
  historicoResiduos(obra: string) {
    return this.prisma.executor.$queryRaw<
      Awaited<ReturnType<RepositorioOperacional["historicoResiduos"]>>
    >`SELECT h.id::text,h.residuo_id::text AS "residuoId",h.situacao,h.autor_id::text AS "autorId",h.instante::text FROM historico_residuo h JOIN residuo r ON r.id=h.residuo_id WHERE r.obra_codigo=${obra} ORDER BY h.instante,h.id`;
  }
  async evidencias(obra: string): Promise<EvidenciaResiduo[]> {
    const rows = await this.prisma.executor.$queryRaw<
      (Omit<EvidenciaResiduo, "tamanho"> & { tamanho: bigint })[]
    >`SELECT e.id::text,e.residuo_id::text AS "residuoId",e.tipo,e.mime,e.tamanho,e.hash,e.chave,e.repositorio,e.autor_id::text AS "autorId",e.chave_comando::text AS "chaveComando" FROM evidencia e JOIN residuo r ON r.id=e.residuo_id WHERE r.obra_codigo=${obra} ORDER BY e.id`;
    return rows.map((e) => ({ ...e, tamanho: Number(e.tamanho) }));
  }
  async anexar(e: EvidenciaResiduo) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.evidencia.create({ data: { ...e, tamanho: BigInt(e.tamanho) } });
  }
  async andamentos(obraCodigo: string) {
    return (
      await this.prisma.executor.andamentoControle.findMany({
        where: { obraCodigo },
        orderBy: [{ registradoEm: "desc" }, { id: "asc" }],
        take: 50,
      })
    ).map((a) => ({
      id: a.id,
      atividadeId: a.atividadeId,
      progresso: a.progresso.toString(),
      dataReferencia: a.dataReferencia.toISOString().slice(0, 10),
      observacao: a.observacao,
    }));
  }
}
