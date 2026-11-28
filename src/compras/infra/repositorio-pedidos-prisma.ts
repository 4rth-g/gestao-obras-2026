import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { totalItemCentavos } from "../../compartilhado/decimal-exato.ts";
import type { DadosRecebimento } from "../entity/recebimento.ts";
import type { Pedido, DadosEmitirPedido } from "../entity/pedido.ts";
import type { RepositorioPedidos } from "../control/contratos-pedidos.ts";
type Linha = Awaited<ReturnType<PrismaService["cliente"]["pedido"]["findFirstOrThrow"]>> & {
  itens: Awaited<ReturnType<PrismaService["cliente"]["itemPedido"]["findMany"]>>;
};
function mapear(p: Linha): Pedido {
  return {
    id: p.id,
    codigo: p.codigo,
    obraCodigo: p.obraCodigo,
    fornecedorId: p.fornecedorId,
    depositoId: p.depositoId,
    categoria: p.categoria as Pedido["categoria"],
    situacao: p.situacao,
    dataEmissao: p.dataEmissao.toISOString().slice(0, 10),
    prazoEntrega: p.prazoEntrega.toISOString().slice(0, 10),
    versao: p.versao,
    chaveComando: p.chaveComando,
    impressao: p.impressao,
    autorId: p.autorId,
    itens: p.itens.map((i) => ({
      id: i.id,
      ...(i.materialId ? { materialId: i.materialId } : {}),
      ...(i.descricaoServico ? { descricaoServico: i.descricaoServico } : {}),
      unidade: i.unidade,
      quantidade: i.quantidade.toString(),
      quantidadeRecebida: i.quantidadeRecebida.toString(),
      precoUnitario: i.precoUnitario.toString(),
    })),
    valorTotalCentavos: p.itens.reduce(
      (n, i) => n + totalItemCentavos(i.quantidade.toString(), i.precoUnitario.toString()),
      0,
    ),
  };
}
@Injectable()
export class RepositorioPedidosPrisma implements RepositorioPedidos {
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
  async buscar(obraCodigo: string, id: string) {
    const p = await this.prisma.executor.pedido.findFirst({
      where: { obraCodigo, id },
      include: { itens: { orderBy: { id: "asc" } } },
    });
    return p ? mapear(p) : undefined;
  }
  async comando(chaveComando: string) {
    const p = await this.prisma.executor.pedido.findUnique({
      where: { chaveComando },
      include: { itens: { orderBy: { id: "asc" } } },
    });
    return p ? mapear(p) : undefined;
  }
  async listar(obraCodigo: string) {
    return (
      await this.prisma.executor.pedido.findMany({
        where: { obraCodigo },
        include: { itens: { orderBy: { id: "asc" } } },
        orderBy: { codigo: "desc" },
      })
    ).map(mapear);
  }
  async fornecedorAtivo(id: string) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.$queryRaw`SELECT id FROM fornecedor WHERE id=${id}::uuid FOR SHARE`;
    return Boolean(await this.prisma.executor.fornecedor.findFirst({ where: { id, ativo: true } }));
  }
  async emitir(obraCodigo: string, autorId: string, d: DadosEmitirPedido, impressao: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor,
      ano = Number(this.hoje().slice(0, 4));
    const seq = await db.sequenciaPedido.upsert({
      where: { ano },
      create: { ano, ultimo: 1 },
      update: { ultimo: { increment: 1 } },
    });
    if (seq.ultimo > 999999) throw new Error("Sequência anual esgotada");
    const p = await db.pedido.create({
      data: {
        codigo: `PC-${ano}-${String(seq.ultimo).padStart(6, "0")}`,
        obraCodigo,
        autorId,
        fornecedorId: d.fornecedorId,
        categoria: d.categoria,
        depositoId: d.depositoId ?? null,
        situacao: "Pendente",
        dataEmissao: new Date(`${this.hoje()}T00:00:00Z`),
        prazoEntrega: new Date(`${d.prazoEntrega}T00:00:00Z`),
        chaveComando: d.chaveComando,
        impressao,
        itens: { create: d.itens },
      },
      include: { itens: { orderBy: { id: "asc" } } },
    });
    return mapear(p);
  }
  async aprovar(p: Pedido, autor: string) {
    this.prisma.exigirTransacao();
    const r = await this.prisma.executor.pedido.updateMany({
      where: { id: p.id, obraCodigo: p.obraCodigo, versao: p.versao, situacao: "Pendente" },
      data: {
        situacao: "Aprovado",
        versao: { increment: 1 },
        aprovadorId: autor,
        aprovadaEm: new Date(),
      },
    });
    if (r.count !== 1) throw new Error("Pedido alterado durante aprovação");
    const atualizado = await this.buscar(p.obraCodigo, p.id);
    if (!atualizado) throw new Error("Pedido ausente");
    return atualizado;
  }
  async recebimentoComando(chaveComando: string) {
    return (
      (await this.prisma.executor.recebimento.findUnique({ where: { chaveComando } })) ?? undefined
    );
  }
  async receber(p: Pedido, autorId: string, d: DadosRecebimento, impressao: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor,
      ano = Number(this.hoje().slice(0, 4));
    const seq = await db.sequenciaRecebimento.upsert({
      where: { ano },
      create: { ano, ultimo: 1 },
      update: { ultimo: { increment: 1 } },
    });
    if (seq.ultimo > 999999) throw new Error("Sequência de recebimentos esgotada");
    const recebido = await db.recebimento.create({
      data: {
        codigo: `RC-${ano}-${String(seq.ultimo).padStart(6, "0")}`,
        pedidoId: p.id,
        data: new Date(`${this.hoje()}T00:00:00Z`),
        chaveComando: d.chaveComando,
        impressao,
        autorId,
        itens: {
          create: d.itens.map((i) => ({ itemPedidoId: i.itemId, quantidade: i.quantidade })),
        },
      },
    });
    for (const i of d.itens) {
      const r = await db.itemPedido.updateMany({
        where: { id: i.itemId, pedidoId: p.id, materialId: { not: null } },
        data: { quantidadeRecebida: { increment: i.quantidade } },
      });
      if (r.count !== 1) throw new Error("Item não pertence ao pedido");
    }
    const itens = await db.itemPedido.findMany({
      where: { pedidoId: p.id, materialId: { not: null } },
    });
    const completo = itens.every((i) => i.quantidadeRecebida.equals(i.quantidade));
    const alterado = await db.pedido.updateMany({
      where: { id: p.id, obraCodigo: p.obraCodigo, versao: d.versao },
      data: { situacao: completo ? "Recebido" : "Recebido parcialmente", versao: { increment: 1 } },
    });
    if (alterado.count !== 1) throw new Error("Pedido alterado durante recebimento");
    return recebido;
  }
}
