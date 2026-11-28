import { afterEach, expect, jest, test } from "@jest/globals";
import { RepositorioInventarioPrisma } from "./repositorio-inventario-prisma.ts";
import type { PrismaService } from "../../servidor/prisma.service.ts";
afterEach(() => {
  jest.useRealTimers();
});
test("limiar de expiração conserva a validade até terminar o dia local", async () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-11-28T01:30:00Z"));
  const limites: string[] = [];
  const prisma = {
    exigirTransacao: () => {},
    executor: {
      reserva: {
        findMany: async (q: { where: { validade: { lt: Date } } }) => {
          limites.push(q.where.validade.lt.toISOString());
          return [];
        },
      },
    },
  } as unknown as PrismaService;
  const repo = new RepositorioInventarioPrisma(prisma);
  await repo.expirar("OBRA");
  expect(limites).toEqual(["2026-11-27T00:00:00.000Z"]);
  jest.setSystemTime(new Date("2026-11-28T03:00:00Z"));
  await repo.expirar("OBRA");
  expect(limites[1]).toBe("2026-11-28T00:00:00.000Z");
});
