import { randomUUID } from "node:crypto";
import { describe, expect, it, jest } from "@jest/globals";
import type { PrismaService } from "../../servidor/prisma.service.ts";
import { PublicadorSaidaOrcamentoLocal } from "./publicador-saida-orcamento-local.ts";

describe("PublicadorSaidaOrcamentoLocal (pendência durável)", () => {
  it("exige transação ativa antes de persistir a pendência", async () => {
    const prisma = {
      exigirTransacao: jest.fn(() => {
        throw new Error("Integração exige uma transação de origem ativa.");
      }),
      executor: {},
    } as unknown as PrismaService;

    const pub = new PublicadorSaidaOrcamentoLocal(prisma);
    await expect(
      pub.publicarSaida({
        movimentacaoId: randomUUID(),
        obraCodigo: "OBR-00001",
        materialId: randomUUID(),
        quantidade: 2.5,
        atividadeId: randomUUID(),
        registradaEm: new Date().toISOString(),
      }),
    ).rejects.toThrow("transação");
  });

  it("grava pendência idempotente pelo movimentacaoId e reprocessa em nova instância após falha", async () => {
    const movId = randomUUID();
    const obraCodigo = "OBR-00001";
    const materialId = randomUUID();
    const atividadeId = randomUUID();
    const agora = new Date("2026-11-27T12:00:00.000Z");

    const bancoSimulado = new Map<
      string,
      {
        id: string;
        movimentacaoId: string;
        obraCodigo: string;
        materialId: string;
        atividadeId: string;
        quantidade: number;
        situacao: string;
        tentativas: number;
        ultimoErro: string | null;
        registradaEm: Date;
        processadaEm: Date | null;
      }
    >();

    const delegate = {
      upsert: jest.fn(
        async (args: {
          where: { movimentacaoId: string };
          create: {
            movimentacaoId: string;
            obraCodigo: string;
            materialId: string;
            atividadeId: string;
            quantidade: number;
            situacao: string;
            registradaEm: Date;
          };
        }) => {
          if (!bancoSimulado.has(args.where.movimentacaoId)) {
            bancoSimulado.set(args.where.movimentacaoId, {
              id: randomUUID(),
              ...args.create,
              tentativas: 0,
              ultimoErro: null,
              processadaEm: null,
            });
          }
          return bancoSimulado.get(args.where.movimentacaoId);
        },
      ),
      findMany: jest.fn(async (args?: { where?: { situacao?: { in?: string[] } } }) => {
        const situacoes = args?.where?.situacao?.in;
        const todos = Array.from(bancoSimulado.values());
        return situacoes ? todos.filter((r) => situacoes.includes(r.situacao)) : todos;
      }),
      updateMany: jest.fn(async (args: { where: { id: string } }) => {
        const reg = Array.from(bancoSimulado.values()).find((r) => r.id === args.where.id);
        if (!reg || (reg.situacao !== "Pendente" && reg.situacao !== "Falha")) {
          return { count: 0 };
        }
        reg.tentativas += 1;
        return { count: 1 };
      }),
      update: jest.fn(
        async (args: {
          where: { id: string };
          data: { situacao: string; ultimoErro?: string | null; processadaEm?: Date };
        }) => {
          const reg = Array.from(bancoSimulado.values()).find((r) => r.id === args.where.id)!;
          reg.situacao = args.data.situacao;
          if (args.data.ultimoErro !== undefined) reg.ultimoErro = args.data.ultimoErro;
          if (args.data.processadaEm !== undefined) reg.processadaEm = args.data.processadaEm;
          return reg;
        },
      ),
    };

    const prisma = {
      exigirTransacao: jest.fn(),
      executor: { pendenciaApropriacaoOrcamento: delegate },
      cliente: { pendenciaApropriacaoOrcamento: delegate },
    } as unknown as PrismaService;

    const instancia1 = new PublicadorSaidaOrcamentoLocal(prisma);
    await instancia1.publicarSaida({
      movimentacaoId: movId,
      obraCodigo,
      materialId,
      quantidade: 1.25,
      atividadeId,
      registradaEm: agora.toISOString(),
    });
    // Segunda chamada com mesma chave não duplica
    await instancia1.publicarSaida({
      movimentacaoId: movId,
      obraCodigo,
      materialId,
      quantidade: 1.25,
      atividadeId,
      registradaEm: agora.toISOString(),
    });
    expect(bancoSimulado.size).toBe(1);

    // Simula reinício do servidor (nova instância lê do banco durável)
    const instancia2 = new PublicadorSaidaOrcamentoLocal(prisma);
    const pendencias = await instancia2.listarPendencias(obraCodigo);
    expect(pendencias).toHaveLength(1);
    expect(pendencias[0]?.situacao).toBe("Pendente");

    // 1ª tentativa falha -> registra erro e mantém recuperável
    const rFalha = await instancia2.reprocessarPendencias(obraCodigo, async () => {
      throw new Error("Módulo Orçamento indisponível");
    });
    expect(rFalha).toEqual({ totalAvaliadas: 1, processadas: 0, falhas: 1 });
    expect((await instancia2.listarPendencias(obraCodigo))[0]?.situacao).toBe("Falha");

    // 2ª tentativa conclui -> marca como Processada e ignora chamadas posteriores
    const recebidos: string[] = [];
    const rOk = await instancia2.reprocessarPendencias(obraCodigo, async (ev) => {
      recebidos.push(ev.movimentacaoId);
    });
    expect(rOk).toEqual({ totalAvaliadas: 1, processadas: 1, falhas: 0 });
    expect(recebidos).toEqual([movId]);

    const rRepetido = await instancia2.reprocessarPendencias(obraCodigo, async (ev) => {
      recebidos.push(ev.movimentacaoId);
    });
    expect(rRepetido).toEqual({ totalAvaliadas: 0, processadas: 0, falhas: 0 });
    expect(recebidos).toEqual([movId]);
  });
});
