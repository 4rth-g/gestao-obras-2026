import { expect, jest, test } from "@jest/globals";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import type { PrismaService } from "../../servidor/prisma.service.ts";
import { RepositorioInventarioPrisma } from "./repositorio-inventario-prisma.ts";

// Exercita a conversão do adaptador instalado sem abrir conexão ao PostgreSQL.
// OID 2278 é a coluna void retornada por preparar_lotes_material.
test("aprovação de ajuste executa função void sem desserializar coluna incompatível", async () => {
  const pool = new Pool();
  const consulta = jest.spyOn(pool, "query").mockResolvedValue({
    fields: [{ name: "preparar_lotes_material", dataTypeID: 2278 }],
    rows: [[""]],
    rowCount: 1,
  } as never);
  const adapter = await new PrismaPg(pool).connect();
  const gravar = jest.fn(async (_dados: unknown) => ({ id: "movimento" }));
  const sql = (partes: TemplateStringsArray) => ({
    sql: partes.join("?"),
    args: [],
    argTypes: [],
  });
  const prisma = {
    exigirTransacao: () => {},
    executor: {
      $executeRaw: (partes: TemplateStringsArray) => adapter.executeRaw(sql(partes)),
      $queryRaw: (partes: TemplateStringsArray) => adapter.queryRaw(sql(partes)),
      depositoMaterial: { upsert: async () => ({}) },
      movimentacao: { create: gravar },
    },
  } as unknown as PrismaService;
  try {
    // Demonstra a incompatibilidade que os ensaios SQL diretos não detectavam.
    await expect(
      adapter.queryRaw({ sql: "SELECT preparar_lotes_material()", args: [], argTypes: [] }),
    ).rejects.toMatchObject({
      cause: { kind: "UnsupportedNativeDataType", type: "void" },
    });
    const repo = new RepositorioInventarioPrisma(prisma);
    await expect(
      repo.decidir(
        {
          id: "ajuste",
          obraCodigo: "OBRA",
          depositoId: "deposito",
          materialId: "material",
          saldoAnterior: "10.0000",
          saldoContado: "8.1250",
          justificativa: "Contagem física",
          situacao: "Pendente",
          versao: 1,
          solicitanteId: "autor",
          decisorId: null,
          motivoDecisao: null,
          chaveComando: "comando",
          impressao: "0".repeat(64),
          solicitadoEm: "2026-11-27",
        },
        "gestor",
        "Aprovado",
        "Contagem aprovada",
      ),
    ).resolves.toBeUndefined();
    expect(gravar).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: "Ajuste",
          quantidade: "1.8750",
          saldoResultante: "8.1250",
        }),
      }),
    );
  } finally {
    await adapter.dispose();
    consulta.mockRestore();
    await pool.end();
  }
});
