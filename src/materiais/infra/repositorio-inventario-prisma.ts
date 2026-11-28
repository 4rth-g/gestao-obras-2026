import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioInventario } from "../control/inventario.ts";
import type {
  AjusteInventario,
  SaldoInventario,
  MovimentoInventario,
} from "../entity/inventario.ts";
import { centavosDeDecimal, decimal4, unidades4 } from "../../compartilhado/decimal-exato.ts";
import { expirarReservasMaterial } from "./repositorio-reservas-prisma.ts";
@Injectable()
export class RepositorioInventarioPrisma implements RepositorioInventario {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
  imprimir(d: unknown) {
    return createHash("sha256").update(JSON.stringify(d)).digest("hex");
  }
  expirar(obraCodigo: string) {
    return expirarReservasMaterial(this.prisma, dataDeHoje(), {
      obraCodigo,
    });
  }
  async validar(obraCodigo: string, depositoId: string, materialId: string) {
    const db = this.prisma.executor;
    this.prisma.exigirTransacao();
    await db.$queryRaw`SELECT id FROM material WHERE id=${materialId}::uuid FOR SHARE`;
    return (
      !!(await db.deposito.findFirst({ where: { id: depositoId, obraCodigo, ativo: true } })) &&
      !!(await db.material.findFirst({ where: { id: materialId, situacao: "Ativa" } }))
    );
  }
  async saldos(obra: string) {
    return this.prisma.executor.$queryRaw<SaldoInventario[]>`
 SELECT d.id AS "depositoId",d.nome AS deposito,m.id AS "materialId",m.descricao_padronizada AS descricao,m.unidade_estoque AS unidade,
 dm.saldo_fisico::text AS fisico,COALESCE(r.q,0)::text AS reservado,(dm.saldo_fisico-COALESCE(r.q,0))::text AS disponivel,dm.estoque_minimo::text AS minimo
 FROM deposito_material dm JOIN deposito d ON d.id=dm.deposito_id JOIN material m ON m.id=dm.material_id
 LEFT JOIN (SELECT deposito_id,material_id,SUM(quantidade_reservada-quantidade_atendida) q FROM reserva_material WHERE situacao IN ('Ativa','Parcialmente atendida') GROUP BY deposito_id,material_id) r ON r.deposito_id=d.id AND r.material_id=m.id
 WHERE d.obra_codigo=${obra} ORDER BY d.nome,m.descricao_padronizada`;
  }
  async historico(obraCodigo: string): Promise<MovimentoInventario[]> {
    return (
      await this.prisma.executor.movimentacao.findMany({
        where: { obraCodigo },
        orderBy: [{ registradaEm: "desc" }, { id: "asc" }],
      })
    ).map((m) => ({
      id: m.id,
      tipo: m.tipo,
      materialId: m.materialId,
      depositoOrigemId: m.depositoOrigemId,
      depositoDestinoId: m.depositoDestinoId,
      quantidade: m.quantidade.toString(),
      saldoResultante: m.saldoResultante?.toString() ?? null,
      atividadeId: m.atividadeId,
      reservaId: m.reservaId,
      responsavelId: m.responsavelId,
      registradaEm: m.registradaEm.toISOString(),
    }));
  }
  async ajustes(obra: string) {
    return this.prisma.executor.$queryRaw<
      AjusteInventario[]
    >`SELECT id::text,obra_codigo AS "obraCodigo",deposito_id::text AS "depositoId",material_id::text AS "materialId",saldo_anterior::text AS "saldoAnterior",saldo_contado::text AS "saldoContado",justificativa,situacao,versao,solicitante_id::text AS "solicitanteId",decisor_id::text AS "decisorId",motivo_decisao AS "motivoDecisao",chave_comando::text AS "chaveComando",impressao,solicitado_em::text AS "solicitadoEm" FROM ajuste_inventario WHERE obra_codigo=${obra} ORDER BY solicitado_em,id`;
  }
  async comando(chave: string) {
    const rows = await this.prisma.executor.$queryRaw<
      { obra: string }[]
    >`SELECT obra_codigo AS obra FROM ajuste_inventario WHERE chave_comando=${chave}::uuid`;
    return rows[0]
      ? (await this.ajustes(rows[0].obra)).find((a) => a.chaveComando === chave)
      : undefined;
  }
  async solicitar(
    obra: string,
    autor: string,
    d: Parameters<RepositorioInventario["solicitar"]>[2],
    impressao: string,
  ) {
    this.prisma.exigirTransacao();
    const saldo =
      (await this.saldos(obra)).find(
        (s) => s.depositoId === d.depositoId && s.materialId === d.materialId,
      )?.fisico ?? "0";
    const rows = await this.prisma.executor.$queryRaw<
      { id: string }[]
    >`INSERT INTO ajuste_inventario(obra_codigo,deposito_id,material_id,saldo_anterior,saldo_contado,justificativa,solicitante_id,chave_comando,impressao) VALUES(${obra},${d.depositoId}::uuid,${d.materialId}::uuid,${saldo}::numeric,${d.saldoContado}::numeric,${d.justificativa},${autor}::uuid,${d.chaveComando}::uuid,${impressao}) RETURNING id::text`;
    return rows[0]!.id;
  }
  async decidir(
    a: AjusteInventario,
    autor: string,
    decisao: "Aprovado" | "Reprovado",
    motivo: string,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const n =
      await db.$executeRaw`UPDATE ajuste_inventario SET situacao=${decisao},versao=versao+1,decisor_id=${autor}::uuid,motivo_decisao=${motivo},decidido_em=now() WHERE id=${a.id}::uuid AND situacao='Pendente' AND versao=${a.versao}`;
    if (n !== 1) throw new Error("Ajuste alterado");
    if (decisao !== "Aprovado") return;
    await db.$executeRaw`SELECT preparar_lotes_material(${a.obraCodigo}::varchar,${a.depositoId}::uuid,${a.materialId}::uuid,${a.saldoAnterior}::numeric)`;
    await db.depositoMaterial.upsert({
      where: { depositoId_materialId: { depositoId: a.depositoId, materialId: a.materialId } },
      create: { depositoId: a.depositoId, materialId: a.materialId, saldoFisico: a.saldoContado },
      update: { saldoFisico: a.saldoContado },
    });
    const diferenca = unidades4(a.saldoContado) - unidades4(a.saldoAnterior);
    await db.movimentacao.create({
      data: {
        obraCodigo: a.obraCodigo,
        tipo: "Ajuste",
        materialId: a.materialId,
        depositoOrigemId: a.depositoId,
        quantidade: decimal4(diferenca < 0n ? -diferenca : diferenca),
        saldoResultante: a.saldoContado,
        responsavelId: autor,
        observacao: `Ajuste ${a.id}: ${motivo}`,
        chaveOrigem: `ajuste:${a.id}`,
      },
    });
  }
  async minimo(d: Parameters<RepositorioInventario["minimo"]>[0]) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.depositoMaterial.upsert({
      where: { depositoId_materialId: { depositoId: d.depositoId, materialId: d.materialId } },
      create: {
        depositoId: d.depositoId,
        materialId: d.materialId,
        estoqueMinimo: d.estoqueMinimo,
      },
      update: { estoqueMinimo: d.estoqueMinimo },
    });
  }
  async situacaoFinanceira(id: string) {
    const rows = await this.prisma.executor.$queryRaw<
      { situacao: string }[]
    >`SELECT situacao FROM entrega_saida_material WHERE movimentacao_id=${id}::uuid`;
    if (!rows[0]) throw new Error("Entrega financeira ausente");
    return rows[0].situacao;
  }
  async consumos(id: string) {
    const rows = await this.prisma.executor.$queryRaw<
      { loteId: string; custoId: string | null; quantidade: string; valor: string | null }[]
    >`SELECT s.lote_id::text AS "loteId",l.custo_id::text AS "custoId",s.quantidade::text,s.valor::text
      FROM consumo_lote s JOIN lote_material l ON l.id=s.lote_id
      WHERE s.movimentacao_id=${id}::uuid AND s.finalidade='Saida' ORDER BY s.lote_id`;
    return rows.map(({ valor, ...s }) => ({
      ...s,
      valorCentavos: valor === null ? null : centavosDeDecimal(valor),
    }));
  }
  async saidaAnterior(chave: string) {
    return (
      await this.prisma.executor.$queryRaw<
        { id: string; impressao: string }[]
      >`SELECT movimentacao_id::text AS id,impressao FROM comando_saida_material WHERE chave=${chave}::uuid`
    )[0];
  }
  async reserva(id: string) {
    const r = await this.prisma.executor.reserva.findUnique({ where: { id } });
    return r
      ? {
          obraCodigo: r.obraCodigo,
          depositoId: r.depositoId,
          materialId: r.materialId,
          atividadeId: r.atividadeId,
          situacao: r.situacao,
          restante: decimal4(
            unidades4(r.quantidadeReservada.toString()) -
              unidades4(r.quantidadeAtendida.toString()),
          ),
        }
      : undefined;
  }
  async sair(
    obra: string,
    autor: string,
    d: Parameters<RepositorioInventario["sair"]>[2],
    impressao: string,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const saldo = await db.depositoMaterial.update({
      where: { depositoId_materialId: { depositoId: d.depositoId, materialId: d.materialId } },
      data: { saldoFisico: { decrement: d.quantidade } },
    });
    if (d.reservaId) {
      const r = await db.reserva.findUniqueOrThrow({ where: { id: d.reservaId } });
      const atendida = unidades4(r.quantidadeAtendida.toString()) + unidades4(d.quantidade);
      const nova = await db.reserva.update({
        where: { id: r.id },
        data: {
          quantidadeAtendida: decimal4(atendida),
          situacao:
            atendida === unidades4(r.quantidadeReservada.toString())
              ? "Atendida"
              : "Parcialmente atendida",
          versao: { increment: 1 },
        },
      });
      await db.historicoReservaMaterial.create({
        data: {
          reservaId: r.id,
          operacao: "Saída",
          situacao: nova.situacao,
          quantidadeReservada: nova.quantidadeReservada,
          quantidadeAtendida: nova.quantidadeAtendida,
          autorId: autor,
        },
      });
    }
    const m = await db.movimentacao.create({
      data: {
        obraCodigo: obra,
        tipo: "Saida",
        materialId: d.materialId,
        depositoOrigemId: d.depositoId,
        atividadeId: d.atividadeId,
        reservaId: d.reservaId,
        quantidade: d.quantidade,
        saldoResultante: saldo.saldoFisico,
        responsavelId: autor,
        observacao: d.observacao,
        chaveOrigem: `saida:${d.chaveComando}`,
      },
    });
    await db.$executeRaw`INSERT INTO comando_saida_material(chave,movimentacao_id,impressao) VALUES(${d.chaveComando}::uuid,${m.id}::uuid,${impressao})`;
    // Entrega durável, com FK: falta de preço não simula custo realizado. Orçamento pode apropriar depois.
    await db.$executeRaw`INSERT INTO entrega_saida_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade) VALUES(${m.id}::uuid,${obra},${d.atividadeId}::uuid,${d.materialId}::uuid,${d.quantidade}::numeric)`;
    return m.id;
  }
}
