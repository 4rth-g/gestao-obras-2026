import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { centavosDeDecimal, decimalDeCentavos } from "../../compartilhado/decimal-exato.ts";
import type {
  CustoParaEstorno,
  DadosEstorno,
  RepositorioEstornos,
} from "../control/estornar-custo.ts";
type Linha = Awaited<ReturnType<PrismaService["cliente"]["custo"]["findFirstOrThrow"]>>;
function mapear(c: Linha, estornos: Linha[]): CustoParaEstorno {
  const valor = centavosDeDecimal(c.valor.toString());
  const saldo =
    valor +
    estornos
      .filter((e) => e.estornadoId === c.id)
      .reduce((n, e) => n + centavosDeDecimal(e.valor.toString()), 0);
  if (!Number.isSafeInteger(saldo)) throw new RangeError("Saldo não seguro");
  return {
    id: c.id,
    codigo: c.codigo,
    obraCodigo: c.obraCodigo,
    categoria: c.categoria,
    etapaId: c.etapaId,
    atividadeId: c.atividadeId,
    situacao: c.situacao,
    valorCentavos: valor,
    origem: c.origem,
    data: c.dataFato.toISOString().slice(0, 10),
    estornadoId: c.estornadoId,
    saldoNaoEstornadoCentavos: c.estornadoId ? 0 : saldo,
    autorId: c.autorId,
    justificativa: c.justificativa,
    impressao: c.impressao,
  };
}
@Injectable()
export class RepositorioEstornosPrisma implements RepositorioEstornos {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
  imprimir(d: unknown) {
    return createHash("sha256").update(JSON.stringify(d)).digest("hex");
  }
  async listar(obraCodigo: string) {
    const todos = await this.prisma.executor.custo.findMany({
      where: { obraCodigo },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    });
    return todos.map((c) => mapear(c, todos));
  }
  async buscar(obraCodigo: string, id: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    await db.$queryRaw`SELECT id FROM custo WHERE obra_codigo=${obraCodigo} AND id=${id}::uuid FOR UPDATE`;
    const c = await db.custo.findFirst({ where: { id, obraCodigo } });
    return c ? mapear(c, await db.custo.findMany({ where: { estornadoId: c.id } })) : undefined;
  }
  async comando(chave: string) {
    const c = await this.prisma.executor.custo.findUnique({
      where: { chaveOrigem: `estorno:${chave}` },
    });
    return c ? mapear(c, []) : undefined;
  }
  async inserir(original: CustoParaEstorno, autorId: string, d: DadosEstorno, impressao: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const fonte = await db.custo.findUniqueOrThrow({ where: { id: original.id } });
    const c = await db.custo.create({
      data: {
        codigo: `EST-${randomUUID()}`,
        obraCodigo: original.obraCodigo,
        chaveOrigem: `estorno:${d.chaveComando}`,
        impressao,
        origem: "Orçamento",
        pedidoId: fonte.pedidoId,
        categoria: original.categoria,
        situacao: original.situacao,
        etapaId: original.etapaId,
        atividadeId: original.atividadeId,
        dataFato: new Date(`${dataDeHoje()}T00:00:00Z`),
        valor: decimalDeCentavos(-d.valorCentavos),
        estornadoId: original.id,
        autorId,
        justificativa: d.justificativa,
      },
    });
    return mapear(c, []);
  }
}
