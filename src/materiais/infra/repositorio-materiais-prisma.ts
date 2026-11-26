import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  RepositorioMateriais,
  ResumoDeposito,
  ResumoMaterial,
  ResumoReserva,
  TransferenciaPendente,
} from "../control/repositorio-materiais.ts";
import {
  calcularSaldoDisponivel,
  normalizarQuantidade,
  type DadosConfirmarTransferencia,
  type DadosEntradaMaterial,
  type DadosSaidaMaterial,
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

  async listarReservasAtivasDaObra(obraCodigo: string): Promise<readonly ResumoReserva[]> {
    const lista = await this.prisma.executor.reserva.findMany({
      where: {
        obraCodigo,
        situacao: { in: ["Ativa", "Parcialmente atendida"] },
      },
      orderBy: { validade: "asc" },
      include: {
        deposito: { select: { nome: true } },
        material: { select: { descricaoPadronizada: true, unidadeEstoque: true } },
      },
    });

    return lista.map((r) => ({
      id: r.id,
      obraCodigo: r.obraCodigo,
      depositoId: r.depositoId,
      depositoNome: r.deposito.nome,
      materialId: r.materialId,
      materialDescricao: r.material.descricaoPadronizada,
      unidadeEstoque: r.material.unidadeEstoque,
      atividadeId: r.atividadeId,
      quantidadeReservada: Number(r.quantidadeReservada),
      quantidadeAtendida: Number(r.quantidadeAtendida),
      validade: r.validade.toISOString().slice(0, 10),
      situacao: r.situacao,
    }));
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

  async buscarReservaPorId(id: string): Promise<ResumoReserva | undefined> {
    const r = await this.prisma.executor.reserva.findUnique({
      where: { id },
      include: {
        deposito: { select: { nome: true } },
        material: { select: { descricaoPadronizada: true, unidadeEstoque: true } },
      },
    });
    if (!r) return undefined;
    return {
      id: r.id,
      obraCodigo: r.obraCodigo,
      depositoId: r.depositoId,
      depositoNome: r.deposito.nome,
      materialId: r.materialId,
      materialDescricao: r.material.descricaoPadronizada,
      unidadeEstoque: r.material.unidadeEstoque,
      atividadeId: r.atividadeId,
      quantidadeReservada: Number(r.quantidadeReservada),
      quantidadeAtendida: Number(r.quantidadeAtendida),
      validade: r.validade.toISOString().slice(0, 10),
      situacao: r.situacao,
    };
  }

  async consultarSaldoDisponivel(depositoId: string, materialId: string): Promise<number> {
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

  async gravarSaida(
    dados: Omit<DadosSaidaMaterial, "reservaId"> & { reservaId?: string },
    responsavelId: string,
  ): Promise<{ id: string; registradaEm: string }> {
    const db = this.prisma.executor;
    const qtd = normalizarQuantidade(dados.quantidade);

    const estoqueAtualizado = await db.depositoMaterial.update({
      where: {
        depositoId_materialId: {
          depositoId: dados.depositoId,
          materialId: dados.materialId,
        },
      },
      data: {
        saldoFisico: { decrement: qtd },
      },
      select: { saldoFisico: true },
    });

    if (dados.reservaId) {
      const reserva = await db.reserva.findUniqueOrThrow({
        where: { id: dados.reservaId },
      });
      const novaAtendida = normalizarQuantidade(Number(reserva.quantidadeAtendida) + qtd);
      const novaSituacao =
        novaAtendida >= Number(reserva.quantidadeReservada) ? "Atendida" : "Parcialmente atendida";

      await db.reserva.update({
        where: { id: dados.reservaId },
        data: {
          quantidadeAtendida: novaAtendida,
          situacao: novaSituacao,
        },
      });
    }

    const mov = await db.movimentacao.create({
      data: {
        obraCodigo: dados.obraCodigo,
        tipo: "Saida",
        materialId: dados.materialId,
        depositoOrigemId: dados.depositoId,
        quantidade: qtd,
        saldoResultante: estoqueAtualizado.saldoFisico,
        atividadeId: dados.atividadeId,
        reservaId: dados.reservaId ?? null,
        responsavelId,
        confirmadaRecebimento: true,
        observacao: dados.observacao ?? null,
      },
      select: { id: true, registradaEm: true },
    });

    return { id: mov.id, registradaEm: mov.registradaEm.toISOString() };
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
