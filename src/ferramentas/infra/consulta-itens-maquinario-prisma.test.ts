import { dataDeHoje } from "../../compartilhado/data.ts";
import { afterEach, expect, jest, test } from "@jest/globals";
import { ConsultaItensMaquinarioPrisma } from "./consulta-itens-maquinario-prisma.ts";
import type { PrismaService } from "../../servidor/prisma.service.ts";
test("situação deriva da agenda global, filtra após calcular e não expõe agenda", async () => {
  const hoje = dataDeHoje();
  const agenda = (tipo: string, extra = {}) => ({
    tipo,
    situacao: "Ativa",
    inicio: new Date(hoje),
    fim: new Date(hoje),
    naturezaBloqueio: null,
    motivo: null,
    retiradaEm: null,
    devolvidaEm: null,
    ...extra,
  });
  const itens = [
    { id: "livre", ativo: true, agenda: [] },
    { id: "reserva", ativo: true, agenda: [agenda("Reserva")] },
    { id: "alocacao", ativo: true, agenda: [agenda("Alocação")] },
    {
      id: "manutencao",
      ativo: true,
      agenda: [agenda("Bloqueio", { naturezaBloqueio: "Manutenção" })],
    },
    {
      id: "bloqueado",
      ativo: true,
      agenda: [agenda("Bloqueio", { naturezaBloqueio: "Outro motivo" })],
    },
    {
      id: "retirado",
      ativo: true,
      agenda: [
        agenda("Alocação", {
          inicio: new Date("2001-01-01"),
          fim: new Date("2001-01-02"),
          retiradaEm: new Date("2001-01-01"),
        }),
      ],
    },
    { id: "inativo", ativo: false, agenda: [] },
    { id: "cancelada", ativo: true, agenda: [agenda("Reserva", { situacao: "Cancelada" })] },
  ].map((i) => ({
    ...i,
    codigo: i.id,
    descricao: i.id,
    categoria: "Teste",
    tipo: "equipamento",
    origem: "proprio",
    identificacao: null,
    diaria: { toString: () => "12.35" },
  }));
  const chamadas: unknown[] = [];
  const prisma = {
    executor: {
      itemMaquinario: {
        findMany: async (q: unknown) => {
          chamadas.push(q);
          return itens;
        },
      },
    },
  } as unknown as PrismaService;
  const repo = new ConsultaItensMaquinarioPrisma(prisma);
  const lista = await repo.listar({});
  expect(lista.map((i) => i.situacao)).toEqual([
    "Disponível",
    "Reservado",
    "Alocado",
    "Em manutenção",
    "Bloqueado",
    "Retirado",
    "Inativo",
    "Disponível",
  ]);
  expect(lista.every((i) => !("agenda" in i))).toBe(true);
  expect((await repo.listar({ situacao: "Em manutenção" })).map((i) => i.id)).toEqual([
    "manutencao",
  ]);
  expect(JSON.stringify(chamadas)).not.toContain("operadorId");
});

afterEach(() => {
  jest.useRealTimers();
});
test("reserva válida hoje continua na situação da lista à noite, até a meia-noite local", async () => {
  jest.useFakeTimers().setSystemTime(new Date("2026-11-28T01:30:00Z"));
  const prisma = {
    executor: {
      itemMaquinario: {
        findMany: async () => [
          {
            id: "item",
            codigo: "FER",
            descricao: "Betoneira",
            categoria: "Teste",
            tipo: "equipamento",
            origem: "proprio",
            identificacao: null,
            diaria: null,
            ativo: true,
            agenda: [
              {
                tipo: "Reserva",
                situacao: "Ativa",
                inicio: new Date("2026-11-27"),
                fim: new Date("2026-11-27"),
                naturezaBloqueio: null,
                motivo: null,
                retiradaEm: null,
                devolvidaEm: null,
              },
            ],
          },
        ],
      },
    },
  } as unknown as PrismaService;
  const consulta = new ConsultaItensMaquinarioPrisma(prisma);
  expect((await consulta.listar({ situacao: "Reservado" })).map((i) => i.id)).toEqual(["item"]);
  jest.setSystemTime(new Date("2026-11-28T03:00:00Z"));
  expect((await consulta.listar({ situacao: "Disponível" })).map((i) => i.id)).toEqual(["item"]);
});
