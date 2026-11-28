import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { MaterialDuplicado, type RepositorioCatalogoMaterial } from "../control/manter-catalogo.ts";
import {
  normalizarDescricaoMaterial,
  type DadosMaterialCatalogo,
  type MaterialCatalogo,
} from "../entity/catalogo-material.ts";
type Linha = Awaited<ReturnType<PrismaService["cliente"]["material"]["findFirstOrThrow"]>>;
function mapear(m: Linha): MaterialCatalogo {
  return {
    id: m.id,
    codigoInterno: m.codigoInterno,
    descricaoPadronizada: m.descricaoPadronizada,
    unidadeEstoque: m.unidadeEstoque,
    categoria: m.categoria,
    situacao: m.situacao,
    versao: m.versao,
  };
}
@Injectable()
export class RepositorioCatalogoPrisma implements RepositorioCatalogoMaterial {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
  async listar() {
    return (
      await this.prisma.executor.material.findMany({ orderBy: { codigoInterno: "asc" } })
    ).map(mapear);
  }
  async opcoes() {
    const db = this.prisma.executor;
    return {
      unidades: (await db.unidadeMaterial.findMany({ orderBy: { valor: "asc" } })).map(
        (u) => u.valor,
      ),
      categorias: (await db.categoriaMaterial.findMany({ orderBy: { valor: "asc" } })).map(
        (c) => c.valor,
      ),
    };
  }
  async registrarOpcao(tipo: "Unidade" | "Categoria", valor: string) {
    const db = this.prisma.executor;
    if (tipo === "Unidade")
      await db.unidadeMaterial.upsert({ where: { valor }, create: { valor }, update: {} });
    else await db.categoriaMaterial.upsert({ where: { valor }, create: { valor }, update: {} });
  }
  async buscar(id: string) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.$queryRaw`SELECT id FROM material WHERE id=${id}::uuid FOR UPDATE`;
    const m = await this.prisma.executor.material.findUnique({ where: { id } });
    return m ? mapear(m) : undefined;
  }
  async utilizado(materialId: string) {
    const db = this.prisma.executor;
    return (
      (await db.movimentacao.count({ where: { materialId } })) > 0 ||
      (await db.reserva.count({ where: { materialId } })) > 0 ||
      (await db.depositoMaterial.count({ where: { materialId } })) > 0
    );
  }
  async existe(descricaoNormalizada: string, unidadeEstoque: string, ignorarId?: string) {
    return Boolean(
      await this.prisma.executor.material.findFirst({
        where: {
          descricaoNormalizada,
          unidadeEstoque,
          ...(ignorarId ? { id: { not: ignorarId } } : {}),
        },
      }),
    );
  }
  async gravar(
    autorId: string,
    d: DadosMaterialCatalogo & { situacao: string },
    existente?: MaterialCatalogo,
  ) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    try {
      let linha: Linha;
      const data = {
        ...d,
        descricaoNormalizada: normalizarDescricaoMaterial(d.descricaoPadronizada),
      };
      if (existente) {
        const n = await db.material.updateMany({
          where: { id: existente.id, versao: existente.versao },
          data: { ...data, versao: { increment: 1 } },
        });
        if (n.count !== 1) throw new Error("Material alterado");
        linha = await db.material.findUniqueOrThrow({ where: { id: existente.id } });
      } else {
        const ano = new Date().getUTCFullYear();
        const seq = await db.sequenciaMaterial.upsert({
          where: { ano },
          create: { ano, ultimo: 1 },
          update: { ultimo: { increment: 1 } },
        });
        linha = await db.material.create({
          data: { ...data, codigoInterno: `MAT-${ano}-${String(seq.ultimo).padStart(6, "0")}` },
        });
      }
      const material = mapear(linha);
      await db.historicoCatalogoMaterial.create({
        data: {
          materialId: material.id,
          operacao: existente ? "Alteração" : "Cadastro",
          autorId,
          dados: { antes: existente ? { ...existente } : null, depois: { ...material } },
        },
      });
      return material;
    } catch (e) {
      if (typeof e === "object" && e !== null && "code" in e && e.code === "P2002")
        throw new MaterialDuplicado();
      throw e;
    }
  }
  async historico() {
    return (
      await this.prisma.executor.historicoCatalogoMaterial.findMany({
        orderBy: [{ instante: "asc" }, { id: "asc" }],
      })
    ).map((h) => ({ ...h, instante: h.instante.toISOString() }));
  }
}
