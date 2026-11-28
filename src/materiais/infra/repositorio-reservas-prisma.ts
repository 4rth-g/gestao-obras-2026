import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { decimal4, unidades4 } from "../../compartilhado/decimal-exato.ts";
import type { RepositorioReservasMaterial } from "../control/contratos-reservas.ts";
import type { DadosReservaMaterial, ReservaMaterial } from "../entity/reserva-material.ts";
type Linha = Awaited<ReturnType<PrismaService["cliente"]["reserva"]["findFirstOrThrow"]>>;
function mapear(r: Linha): ReservaMaterial {
  return {
    ...r,
    quantidadeReservada: r.quantidadeReservada.toString(),
    quantidadeAtendida: r.quantidadeAtendida.toString(),
    validade: r.validade.toISOString().slice(0, 10),
  };
}
/** Chamado sob bloqueio da Obra. Validade inclui o dia informado. */
export async function expirarReservasMaterial(
  prisma: PrismaService,
  hoje: string,
  filtro: { obraCodigo?: string; depositoId?: string },
) {
  prisma.exigirTransacao();
  const db = prisma.executor;
  const antigas = await db.reserva.findMany({
    where: {
      ...filtro,
      validade: { lt: new Date(`${hoje}T00:00:00Z`) },
      situacao: { in: ["Ativa", "Parcialmente atendida"] },
    },
    orderBy: { id: "asc" },
  });
  for (const r of antigas) {
    const atualizada = await db.reserva.update({
      where: { id: r.id },
      data: { situacao: "Expirada", versao: { increment: 1 } },
    });
    await db.historicoReservaMaterial.create({
      data: {
        reservaId: r.id,
        operacao: "Expiração",
        situacao: "Expirada",
        quantidadeReservada: atualizada.quantidadeReservada,
        quantidadeAtendida: atualizada.quantidadeAtendida,
        autorId: null,
      },
    });
  }
}
@Injectable()
export class RepositorioReservasPrisma implements RepositorioReservasMaterial {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
  hoje() {
    return dataDeHoje();
  }
  imprimir(d: unknown) {
    return createHash("sha256").update(JSON.stringify(d)).digest("hex");
  }
  expirar(obraCodigo: string) {
    return expirarReservasMaterial(this.prisma, this.hoje(), { obraCodigo });
  }
  async comando(chaveComando: string) {
    const r = await this.prisma.executor.reserva.findUnique({ where: { chaveComando } });
    return r ? mapear(r) : undefined;
  }
  async buscar(obraCodigo: string, id: string) {
    const r = await this.prisma.executor.reserva.findFirst({ where: { obraCodigo, id } });
    return r ? mapear(r) : undefined;
  }
  async listar(obraCodigo: string) {
    return (
      await this.prisma.executor.reserva.findMany({
        where: { obraCodigo },
        orderBy: { criadaEm: "desc" },
      })
    ).map(mapear);
  }
  async historico(obraCodigo: string) {
    return (
      await this.prisma.executor.historicoReservaMaterial.findMany({
        where: { reserva: { obraCodigo } },
        orderBy: [{ instante: "asc" }, { id: "asc" }],
      })
    ).map((h) => ({
      ...h,
      quantidadeReservada: h.quantidadeReservada.toString(),
      quantidadeAtendida: h.quantidadeAtendida.toString(),
      instante: h.instante.toISOString(),
    }));
  }
  async materialDeposito(obraCodigo: string, depositoId: string, materialId: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    await db.$queryRaw`SELECT id FROM deposito WHERE id=${depositoId}::uuid FOR SHARE`;
    await db.$queryRaw`SELECT id FROM material WHERE id=${materialId}::uuid FOR SHARE`;
    return (
      Boolean(
        await db.deposito.findFirst({ where: { id: depositoId, obraCodigo, ativo: true } }),
      ) && Boolean(await db.material.findFirst({ where: { id: materialId, situacao: "Ativa" } }))
    );
  }
  async disponivel(depositoId: string, materialId: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    await db.$queryRaw`SELECT deposito_id FROM deposito_material WHERE deposito_id=${depositoId}::uuid AND material_id=${materialId}::uuid FOR UPDATE`;
    const saldo = await db.depositoMaterial.findUnique({
      where: { depositoId_materialId: { depositoId, materialId } },
    });
    const reservas = await db.reserva.findMany({
      where: { depositoId, materialId, situacao: { in: ["Ativa", "Parcialmente atendida"] } },
    });
    const reservado = reservas.reduce(
      (n, r) =>
        n +
        unidades4(r.quantidadeReservada.toString()) -
        unidades4(r.quantidadeAtendida.toString()),
      0n,
    );
    return decimal4((saldo ? unidades4(saldo.saldoFisico.toString()) : 0n) - reservado);
  }
  async inserir(
    obraCodigo: string,
    responsavelId: string,
    d: DadosReservaMaterial,
    impressao: string,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const r = await db.reserva.create({
      data: {
        obraCodigo,
        responsavelId,
        depositoId: d.depositoId,
        materialId: d.materialId,
        atividadeId: d.atividadeId,
        quantidadeReservada: d.quantidade,
        validade: new Date(`${d.validade}T00:00:00Z`),
        chaveComando: d.chaveComando,
        impressao,
      },
    });
    await db.historicoReservaMaterial.create({
      data: {
        reservaId: r.id,
        operacao: "Reserva",
        situacao: r.situacao,
        quantidadeReservada: r.quantidadeReservada,
        quantidadeAtendida: r.quantidadeAtendida,
        autorId: responsavelId,
      },
    });
    return mapear(r);
  }
  async cancelar(r: ReservaMaterial, autorId: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const alteradas = await db.reserva.updateMany({
      where: {
        id: r.id,
        obraCodigo: r.obraCodigo,
        versao: r.versao,
        situacao: { in: ["Ativa", "Parcialmente atendida"] },
      },
      data: { situacao: "Cancelada", versao: { increment: 1 } },
    });
    if (alteradas.count !== 1) throw new Error("Reserva alterada");
    await db.historicoReservaMaterial.create({
      data: {
        reservaId: r.id,
        operacao: "Cancelamento",
        situacao: "Cancelada",
        quantidadeReservada: r.quantidadeReservada,
        quantidadeAtendida: r.quantidadeAtendida,
        autorId,
      },
    });
    const atual = await this.buscar(r.obraCodigo, r.id);
    if (!atual) throw new Error("Reserva ausente");
    return atual;
  }
}
