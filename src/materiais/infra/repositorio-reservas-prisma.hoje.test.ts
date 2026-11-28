import { afterEach, expect, it, jest } from "@jest/globals";
import type { PrismaService } from "../../servidor/prisma.service.ts";
import { RepositorioReservasPrisma } from "./repositorio-reservas-prisma.ts";

afterEach(() => {
  jest.useRealTimers();
});

it("hoje() segue o horário de Brasília: às 22h30 de 27/11 ainda é dia 27", () => {
  jest.useFakeTimers({ now: new Date("2026-11-28T01:30:00Z") });
  expect(new RepositorioReservasPrisma({} as PrismaService).hoje()).toBe("2026-11-27");
});
