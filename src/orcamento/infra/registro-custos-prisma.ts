import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { decimalDeCentavos } from "../../compartilhado/decimal-exato.ts";
import { centavosDeDecimal } from "../../compartilhado/decimal-exato.ts";
import { CATEGORIAS_CUSTO } from "../entity/esquema-orcamento.ts";
import type { CompromissoPedido, RegistroCustos } from "../control/registro-custos.ts";
@Injectable()
export class RegistroCustosPrisma implements RegistroCustos {
  constructor(private readonly prisma: PrismaService) {}
  async comprometer(e: CompromissoPedido) {
    this.prisma.exigirTransacao();
    if (!(CATEGORIAS_CUSTO as readonly string[]).includes(e.categoria) || e.valorCentavos < 0)
      throw new Error("Custo inválido");
    const db = this.prisma.executor;
    const chaveOrigem = `pedido:${e.pedidoId}:aprovacao`;
    const impressao = createHash("sha256").update(JSON.stringify(e)).digest("hex");
    const antigo = await db.custo.findUnique({ where: { chaveOrigem } });
    if (antigo) {
      if (antigo.impressao !== impressao) throw new Error("Evento financeiro divergente");
      return;
    }
    await db.custo.create({
      data: {
        codigo: `CUS-${e.pedidoId}`,
        chaveOrigem,
        impressao,
        origem: "Compras",
        pedidoId: e.pedidoId,
        obraCodigo: e.obra,
        categoria: e.categoria,
        dataFato: new Date(`${e.data}T00:00:00Z`),
        situacao: "Comprometido",
        valor: decimalDeCentavos(e.valorCentavos),
      },
    });
  }
  async realizarRecebimento(e: CompromissoPedido & { recebimentoId: string }) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const chaveOrigem = `recebimento:${e.recebimentoId}`;
    const impressao = createHash("sha256").update(JSON.stringify(e)).digest("hex");
    const anterior = await db.custo.findUnique({ where: { chaveOrigem } });
    if (anterior) {
      if (anterior.impressao !== impressao) throw new Error("Recebimento financeiro divergente");
      return anterior.id;
    }
    await db.$queryRaw`SELECT id FROM custo WHERE pedido_id=${e.pedidoId}::uuid AND situacao='Comprometido' FOR UPDATE`;
    const compromisso = await db.custo.findUnique({
      where: { chaveOrigem: `pedido:${e.pedidoId}:aprovacao` },
    });
    if (
      !compromisso ||
      compromisso.obraCodigo !== e.obra ||
      compromisso.categoria !== e.categoria ||
      e.valorCentavos < 0
    )
      throw new Error("Compromisso não encontrado ou incompatível");
    const restante = centavosDeDecimal(compromisso.valor.toString()) - e.valorCentavos;
    if (!Number.isSafeInteger(restante) || restante < 0)
      throw new Error("Recebimento excede compromisso");
    await db.custo.update({
      where: { id: compromisso.id },
      data: { valor: decimalDeCentavos(restante) },
    });
    const custo = await db.custo.create({
      data: {
        codigo: `CUS-${e.recebimentoId}`,
        chaveOrigem,
        impressao,
        origem: "Compras",
        pedidoId: e.pedidoId,
        obraCodigo: e.obra,
        categoria: e.categoria,
        dataFato: new Date(`${e.data}T00:00:00Z`),
        situacao: "Realizado",
        valor: decimalDeCentavos(e.valorCentavos),
      },
    });
    return custo.id;
  }
  async realizarAlocacao(e: Parameters<RegistroCustos["realizarAlocacao"]>[0]) {
    this.prisma.exigirTransacao();
    if (
      !Number.isSafeInteger(e.dias) ||
      e.dias < 1 ||
      !Number.isSafeInteger(e.diariaCentavos) ||
      e.diariaCentavos < 0
    )
      throw new Error("Dias ou diária inválidos");
    const valor = Number(BigInt(e.dias) * BigInt(e.diariaCentavos));
    const db = this.prisma.executor,
      chaveOrigem = `alocacao:${e.origem}:${e.alocacaoId}:conclusao`;
    const impressao = createHash("sha256").update(JSON.stringify(e)).digest("hex");
    const anterior = await db.custo.findUnique({ where: { chaveOrigem } });
    if (anterior) {
      if (anterior.impressao !== impressao) throw new Error("Conclusão divergente");
      return;
    }
    await db.custo.create({
      data: {
        codigo: `${e.origem === "Ferramentas" ? "CFE" : "CPE"}-${e.alocacaoId}`,
        obraCodigo: e.obra,
        chaveOrigem,
        impressao,
        origem: e.origem,
        categoria: e.origem === "Ferramentas" ? "Equipamentos" : "Mão de Obra",
        situacao: "Realizado",
        etapaId: e.etapaId,
        atividadeId: e.atividadeId,
        dataFato: new Date(`${e.data}T00:00:00Z`),
        valor: decimalDeCentavos(valor),
      },
    });
  }
}
