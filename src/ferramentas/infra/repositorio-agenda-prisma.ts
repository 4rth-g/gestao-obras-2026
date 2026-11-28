import { dataDeHoje } from "../../compartilhado/data.ts";
import type { DadosBloqueioItem, MovimentoItem } from "../entity/movimento-item.ts";
import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { centavosDeDecimal, decimalDeCentavos } from "../../compartilhado/decimal-exato.ts";
import type { RepositorioAgendaItens } from "../control/contratos-agenda.ts";
import type { DadosAgendaItem, ItemParaAgenda, OperacaoAgendaItem } from "../entity/agenda-item.ts";
type LinhaItem = Awaited<
  ReturnType<PrismaService["cliente"]["itemMaquinario"]["findFirstOrThrow"]>
> & { qualificacoesExigidas: { qualificacaoId: string }[] };
type LinhaAgenda = Awaited<
  ReturnType<PrismaService["cliente"]["agendaItemMaquinario"]["findFirstOrThrow"]>
>;
function itemMapear(i: LinhaItem): ItemParaAgenda {
  return {
    id: i.id,
    codigo: i.codigo,
    descricao: i.descricao,
    categoria: i.categoria,
    tipo: i.tipo,
    origem: i.origem,
    ativo: i.ativo,
    diariaCentavos: i.diaria === null ? null : centavosDeDecimal(i.diaria.toString()),
    qualificacoes: i.qualificacoesExigidas.map((q) => q.qualificacaoId),
  };
}
function agendaMapear(a: LinhaAgenda): OperacaoAgendaItem {
  return {
    ...a,
    tipo: a.tipo as OperacaoAgendaItem["tipo"],
    encerradoEm: a.encerradoEm?.toISOString() ?? null,
    inicio: a.inicio.toISOString().slice(0, 10),
    fim: a.fim.toISOString().slice(0, 10),
    diariaCentavos:
      a.diariaSnapshot === null ? null : centavosDeDecimal(a.diariaSnapshot.toString()),
    retiradaEm: a.retiradaEm?.toISOString() ?? null,
    devolvidaEm: a.devolvidaEm?.toISOString() ?? null,
  };
}
@Injectable()
export class RepositorioAgendaPrisma implements RepositorioAgendaItens {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 20000);
  }
  hoje() {
    return dataDeHoje();
  }
  imprimir(d: unknown) {
    return createHash("sha256").update(JSON.stringify(d)).digest("hex");
  }
  async item(id: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    await db.$queryRaw`SELECT id FROM item_maquinario WHERE id=${id}::uuid FOR UPDATE`;
    await db.$queryRaw`SELECT item_id FROM qualificacao_exigida_item WHERE item_id=${id}::uuid FOR SHARE`;
    const i = await db.itemMaquinario.findUnique({
      where: { id },
      include: { qualificacoesExigidas: true },
    });
    return i ? itemMapear(i) : undefined;
  }
  async itens() {
    return (
      await this.prisma.executor.itemMaquinario.findMany({
        include: { qualificacoesExigidas: true },
        orderBy: { codigo: "asc" },
      })
    ).map(itemMapear);
  }
  async agenda(itemId: string) {
    return (
      await this.prisma.executor.agendaItemMaquinario.findMany({
        where: { itemId },
        orderBy: [{ inicio: "asc" }, { codigo: "asc" }],
      })
    ).map(agendaMapear);
  }
  async agendaTodos() {
    return (await this.prisma.executor.agendaItemMaquinario.findMany()).map(agendaMapear);
  }
  async historico(itemId: string) {
    return (
      await this.prisma.executor.historicoItemMaquinario.findMany({
        where: { itemId },
        orderBy: [{ instante: "asc" }, { id: "asc" }],
      })
    ).map((h) => ({ ...h, instante: h.instante.toISOString() }));
  }
  async comando(chaveComando: string) {
    const a = await this.prisma.executor.agendaItemMaquinario.findUnique({
      where: { chaveComando },
    });
    return a ? agendaMapear(a) : undefined;
  }
  async substituir(reservaId: string, autorId: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const r = await db.agendaItemMaquinario.findFirst({
      where: { id: reservaId, tipo: "Reserva", situacao: "Ativa" },
    });
    if (!r) throw new Error("Reserva não substituível");
    await db.agendaItemMaquinario.update({
      where: { id: r.id },
      data: { situacao: "Substituída", versao: { increment: 1 } },
    });
    await db.historicoItemMaquinario.create({
      data: { itemId: r.itemId, agendaId: r.id, operacao: "Substituição por alocação", autorId },
    });
  }
  async inserir(
    tipo: "Reserva" | "Alocação",
    obraCodigo: string,
    autorId: string,
    d: DadosAgendaItem,
    item: ItemParaAgenda,
    impressao: string,
    reservaSubstituidaId: string | null,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor,
      ano = Number(this.hoje().slice(0, 4)),
      prefixo = tipo === "Reserva" ? "RFI" : "AFI";
    const seq = await db.sequenciaCodigo.upsert({
      where: { tipo_ano: { tipo: prefixo, ano } },
      create: { tipo: prefixo, ano, proximoNumero: 2 },
      update: { proximoNumero: { increment: 1 } },
    });
    const a = await db.agendaItemMaquinario.create({
      data: {
        codigo: `${prefixo}-${ano}-${String(seq.proximoNumero - 1).padStart(6, "0")}`,
        tipo,
        obraCodigo,
        autorId,
        itemId: item.id,
        atividadeId: d.atividadeId,
        operadorId: d.operadorId,
        inicio: new Date(`${d.inicio}T00:00:00Z`),
        fim: new Date(`${d.fim}T00:00:00Z`),
        diariaSnapshot:
          tipo === "Alocação" && item.origem === "proprio" && item.diariaCentavos !== null
            ? decimalDeCentavos(item.diariaCentavos)
            : null,
        origemItem: item.origem,
        reservaSubstituidaId,
        chaveComando: d.chaveComando,
        impressao,
      },
    });
    await db.historicoItemMaquinario.create({
      data: { itemId: item.id, agendaId: a.id, operacao: tipo, autorId },
    });
    return agendaMapear(a);
  }
  async buscar(obra: string, id: string) {
    const a = await this.prisma.executor.agendaItemMaquinario.findFirst({
      where: { id, OR: [{ obraCodigo: obra }, { obraCodigo: null, tipo: "Bloqueio" }] },
    });
    return a ? agendaMapear(a) : undefined;
  }
  async comandoMovimento(chave: string) {
    return (
      (await this.prisma.executor.comandoMovimentoItem.findUnique({ where: { chave } })) ??
      undefined
    );
  }
  async movimentar(
    a: OperacaoAgendaItem,
    operacao: MovimentoItem,
    autorId: string,
    chave: string,
    impressao: string,
    dias: number | null,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor,
      agora = new Date();
    const data =
      operacao === "Retirada"
        ? { retiradaEm: agora }
        : operacao === "Devolução"
          ? { devolvidaEm: agora, situacao: "Concluída", diasCobrados: dias }
          : { encerradoEm: agora, situacao: "Concluída" };
    const alteradas = await db.agendaItemMaquinario.updateMany({
      where: { id: a.id, versao: a.versao, situacao: "Ativa" },
      data: { ...data, versao: { increment: 1 } },
    });
    if (alteradas.count !== 1) throw new Error("Agenda alterada por outro usuário");
    await db.comandoMovimentoItem.create({
      data: { chave, agendaId: a.id, operacao, autorId, impressao },
    });
    await db.historicoItemMaquinario.create({
      data: { itemId: a.itemId, agendaId: a.id, operacao, autorId },
    });
    return agendaMapear(await db.agendaItemMaquinario.findUniqueOrThrow({ where: { id: a.id } }));
  }
  async bloquear(autorId: string, d: DadosBloqueioItem, item: ItemParaAgenda, impressao: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor,
      ano = Number(this.hoje().slice(0, 4));
    const seq = await db.sequenciaCodigo.upsert({
      where: { tipo_ano: { tipo: "BFI", ano } },
      create: { tipo: "BFI", ano, proximoNumero: 2 },
      update: { proximoNumero: { increment: 1 } },
    });
    const a = await db.agendaItemMaquinario.create({
      data: {
        codigo: `BFI-${ano}-${String(seq.proximoNumero - 1).padStart(6, "0")}`,
        itemId: item.id,
        tipo: "Bloqueio",
        origemItem: item.origem,
        inicio: new Date(`${d.inicio}T00:00:00Z`),
        fim: new Date(`${d.fim}T00:00:00Z`),
        naturezaBloqueio: d.natureza,
        motivo: d.motivo || d.natureza,
        chaveComando: d.chaveComando,
        impressao,
        autorId,
      },
    });
    await db.historicoItemMaquinario.create({
      data: { itemId: item.id, agendaId: a.id, operacao: "Bloqueio", autorId },
    });
    return agendaMapear(a);
  }
}
