import { afterEach, expect, jest, test } from "@jest/globals";
import { RepositorioConclusaoPrisma } from "./repositorio-conclusao-prisma.ts";
import { concluirAlocacao, type ServicosConclusaoPessoas } from "../control/concluir-alocacao.ts";
import type { PrismaService } from "../../servidor/prisma.service.ts";
afterEach(() => {
  jest.useRealTimers();
});
test.each([
  ["2026-11-28T01:30:00Z", "PeriodoNaoConcluido", 0],
  ["2026-11-28T02:59:59Z", "PeriodoNaoConcluido", 0],
  ["2026-11-28T03:00:00Z", "Sucesso", 1],
])("relógio do repositório protege conclusão/custo em %s", async (instante, tipo, esperado) => {
  jest.useFakeTimers().setSystemTime(new Date(instante as string));
  const id = "11111111-1111-4111-8111-111111111111";
  const calendario = new RepositorioConclusaoPrisma({} as PrismaService);
  const alocacao = {
    id,
    obra: "OBRA",
    atividadeId: id,
    pessoaId: id,
    inicio: "2026-11-26",
    fim: "2026-11-27",
    diariaCentavos: 1000,
    concluida: false,
  };
  let custos = 0;
  const s: ServicosConclusaoPessoas = {
    repo: {
      hoje: () => calendario.hoje(),
      transacionar: async (f) => f(),
      listar: async () => [alocacao],
      concluir: async () => {
        alocacao.concluida = true;
      },
    },
    obras: {
      consultarContexto: async () => ({
        codigo: "OBRA",
        nome: "Obra",
        inicioPrevisto: "2026-01-01",
        terminoPrevisto: "2027-12-31",
        situacao: "Em execução",
        usuario: { id, ativo: true, gestor: true, administrador: false },
        papeis: ["Gestor da obra"],
      }),
      listarContextos: async () => [],
    },
    plano: {
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: { atividades: [{ id, etapaId: id }] },
      }),
    } as unknown as ServicosConclusaoPessoas["plano"],
    custos: {
      realizarAlocacao: async () => {
        custos++;
      },
    } as unknown as ServicosConclusaoPessoas["custos"],
  };
  const u = { id, nome: "Gestor", email: null, perfis: ["gestor" as const] };
  expect((await concluirAlocacao(s, u, "OBRA", id)).tipo).toBe(tipo);
  expect((await concluirAlocacao(s, u, "OBRA", id)).tipo).toBe(tipo);
  expect(custos).toBe(esperado);
  expect(alocacao.concluida).toBe(esperado === 1);
});
