import { dataDeHoje } from "../../compartilhado/data.ts";
import { expirarReservasMaterial } from "./repositorio-reservas-prisma.ts";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  RepositorioMateriais,
  ResumoDeposito,
  ResumoMaterial,
  TransferenciaPendente,
} from "../control/repositorio-materiais.ts";
import {
  calcularSaldoDisponivel,
  normalizarQuantidade,
  type DadosConfirmarTransferencia,
  type DadosEntradaMaterial,
  type DadosTransferenciaMaterial,
} from "../entity/esquema-movimentacao.ts";
import { Transferencia } from "../entity/transferencia.ts";

@Injectable()
export class RepositorioMateriaisPrisma implements RepositorioMateriais {
  constructor(private readonly prisma: PrismaService) {}

  transacionar<T>(operacao: () => Promise<T>): Promise<T> {
    return this.prisma.transacionar(operacao);
  }

  async listarMateriaisAtivos(): Promise<readonly ResumoMaterial[]> {
    return this.prisma.executor.material.findMany({
      where: { situacao: "Ativa" },
      orderBy: { descricaoPadronizada: "asc" },
      select: {
        id: true,
        codigoInterno: true,
        descricaoPadronizada: true,
        unidadeEstoque: true,
        situacao: true,
      },
    });
  }

  async listarDepositosDaObra(obraCodigo: string): Promise<readonly ResumoDeposito[]> {
    return this.prisma.executor.deposito.findMany({
      where: { obraCodigo, ativo: true },
      orderBy: { nome: "asc" },
      select: { id: true, obraCodigo: true, nome: true, ativo: true },
    });
  }

  async listarTransferenciasPendentes(
    obraCodigo: string,
  ): Promise<readonly TransferenciaPendente[]> {
    const lista = await this.prisma.executor.movimentacao.findMany({
      where: {
        obraCodigo,
        tipo: "Transferencia",
        confirmadaRecebimento: false,
      },
      orderBy: { registradaEm: "desc" },
      include: {
        material: { select: { descricaoPadronizada: true, unidadeEstoque: true } },
        depositoOrigem: { select: { nome: true } },
        depositoDestino: { select: { nome: true } },
      },
    });

    return lista
      .filter((m) => m.depositoDestinoId !== null && m.depositoDestino !== null)
      .map((m) => ({
        id: m.id,
        obraCodigo: m.obraCodigo,
        materialId: m.materialId,
        materialDescricao: m.material.descricaoPadronizada,
        unidadeEstoque: m.material.unidadeEstoque,
        depositoOrigemId: m.depositoOrigemId,
        depositoOrigemNome: m.depositoOrigem.nome,
        depositoDestinoId: m.depositoDestinoId!,
        depositoDestinoNome: m.depositoDestino!.nome,
        quantidade: Number(m.quantidade),
        responsavelId: m.responsavelId,
        registradaEm: m.registradaEm.toISOString(),
      }));
  }

  async buscarMaterialPorId(id: string): Promise<ResumoMaterial | undefined> {
    const m = await this.prisma.executor.material.findUnique({
      where: { id },
      select: {
        id: true,
        codigoInterno: true,
        descricaoPadronizada: true,
        unidadeEstoque: true,
        situacao: true,
      },
    });
    return m ?? undefined;
  }

  async buscarDepositoPorId(id: string): Promise<ResumoDeposito | undefined> {
    const d = await this.prisma.executor.deposito.findUnique({
      where: { id },
      select: { id: true, obraCodigo: true, nome: true, ativo: true },
    });
    return d ?? undefined;
  }

  async consultarSaldoDisponivel(depositoId: string, materialId: string): Promise<number> {
    await expirarReservasMaterial(this.prisma, dataDeHoje(), {
      depositoId,
    });
    const [estoque, reservas] = await Promise.all([
      this.prisma.executor.depositoMaterial.findUnique({
        where: { depositoId_materialId: { depositoId, materialId } },
        select: { saldoFisico: true },
      }),
      this.prisma.executor.reserva.findMany({
        where: {
          depositoId,
          materialId,
          situacao: { in: ["Ativa", "Parcialmente atendida"] },
        },
        select: { quantidadeReservada: true, quantidadeAtendida: true },
      }),
    ]);

    const saldoFisico = estoque ? Number(estoque.saldoFisico) : 0;
    const totalReservado = reservas.reduce(
      (acc, r) => acc + (Number(r.quantidadeReservada) - Number(r.quantidadeAtendida)),
      0,
    );
    return calcularSaldoDisponivel(saldoFisico, totalReservado);
  }

  async gravarEntrada(dados: DadosEntradaMaterial, responsavelId: string): Promise<{ id: string }> {
    const db = this.prisma.executor;
    const qtd = normalizarQuantidade(dados.quantidade);

    const estoqueAtualizado = await db.depositoMaterial.upsert({
      where: {
        depositoId_materialId: {
          depositoId: dados.depositoId,
          materialId: dados.materialId,
        },
      },
      create: {
        depositoId: dados.depositoId,
        materialId: dados.materialId,
        saldoFisico: qtd,
      },
      update: {
        saldoFisico: { increment: qtd },
      },
      select: { saldoFisico: true },
    });

    return db.movimentacao.create({
      data: {
        obraCodigo: dados.obraCodigo,
        tipo: "Entrada",
        materialId: dados.materialId,
        depositoOrigemId: dados.depositoId,
        quantidade: qtd,
        saldoResultante: estoqueAtualizado.saldoFisico,
        responsavelId,
        confirmadaRecebimento: true,
        observacao: dados.observacao ?? null,
      },
      select: { id: true },
    });
  }

  async gravarTransferenciaEnvio(
    dados: DadosTransferenciaMaterial,
    responsavelId: string,
  ): Promise<{ id: string }> {
    const db = this.prisma.executor;
    const qtd = normalizarQuantidade(dados.quantidade);

    await db.depositoMaterial.update({
      where: {
        depositoId_materialId: {
          depositoId: dados.depositoOrigemId,
          materialId: dados.materialId,
        },
      },
      data: {
        saldoFisico: { decrement: qtd },
      },
    });

    return db.movimentacao.create({
      data: {
        obraCodigo: dados.obraCodigo,
        tipo: "Transferencia",
        materialId: dados.materialId,
        depositoOrigemId: dados.depositoOrigemId,
        depositoDestinoId: dados.depositoDestinoId,
        quantidade: qtd,
        responsavelId,
        confirmadaRecebimento: false,
        observacao: dados.observacao ?? null,
      },
      select: { id: true },
    });
  }

  async confirmarRecebimentoTransferencia(
    obraCodigo: string,
    dados: DadosConfirmarTransferencia,
    confirmadaPorId: string,
  ): Promise<{ ok: true } | { erro: "NaoEncontrada" | "OutraObra" | "JaConfirmada" }> {
    const db = this.prisma.executor;
    const mov = await db.movimentacao.findUnique({
      where: { id: dados.movimentacaoId },
    });

    if (!mov || mov.tipo !== "Transferencia" || !mov.depositoDestinoId) {
      return { erro: "NaoEncontrada" };
    }

    const transferencia = new Transferencia({
      id: mov.id,
      obraCodigo: mov.obraCodigo,
      materialId: mov.materialId,
      depositoOrigemId: mov.depositoOrigemId,
      depositoDestinoId: mov.depositoDestinoId,
      quantidade: Number(mov.quantidade),
      confirmadaRecebimento: mov.confirmadaRecebimento,
      confirmadaPorId: mov.confirmadaPorId,
      confirmadaEm: mov.confirmadaEm,
    });

    const validacaoDominio = transferencia.confirmarRecebimento(obraCodigo, confirmadaPorId);
    if (!validacaoDominio.ok) {
      return { erro: validacaoDominio.erro };
    }

    // Atualização atômica condicionada à Obra autorizada e ao estado não confirmado
    const atualizadas = await db.movimentacao.updateMany({
      where: {
        id: mov.id,
        obraCodigo,
        confirmadaRecebimento: false,
      },
      data: {
        confirmadaRecebimento: true,
        confirmadaPorId,
        confirmadaEm: validacaoDominio.estado.confirmadaEm,
      },
    });

    if (atualizadas.count === 0) {
      return { erro: "JaConfirmada" };
    }

    await db.depositoMaterial.upsert({
      where: {
        depositoId_materialId: {
          depositoId: mov.depositoDestinoId,
          materialId: mov.materialId,
        },
      },
      create: {
        depositoId: mov.depositoDestinoId,
        materialId: mov.materialId,
        saldoFisico: mov.quantidade,
      },
      update: {
        saldoFisico: { increment: mov.quantidade },
      },
    });

    return { ok: true };
  }
}
