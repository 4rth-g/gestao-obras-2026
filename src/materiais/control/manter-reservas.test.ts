import { describe, expect, test } from "@jest/globals";
import {
  reservarMaterial,
  cancelarReservaMaterial,
  consultarReservasMaterial,
  type ServicosReservasMaterial,
} from "./manter-reservas.ts";
import type { ReservaMaterial } from "../entity/reserva-material.ts";
import { decimal4, unidades4 } from "../../compartilhado/decimal-exato.ts";
const id = "11111111-1111-4111-8111-111111111111",
  outro = "22222222-2222-4222-8222-222222222222";
const u = { id, nome: "Integrante", email: null, perfis: ["padrao" as const] };
const entrada = () => ({
  chaveComando: id,
  depositoId: id,
  materialId: id,
  atividadeId: id,
  quantidade: "2.125",
  validade: "2027-01-01",
});
function preparar() {
  let reservas: ReservaMaterial[] = [],
    referencias = 0;
  let hoje = "2026-11-26";
  const atividade = {
    id,
    etapaId: outro,
    codigo: "PEX-ATI-0001",
    nome: "Atividade",
    inicioPlanejado: "2026-01-01",
    terminoPlanejado: "2027-01-01",
    peso: 1,
    prioridade: "Normal" as const,
    responsavelId: id,
    progresso: 0,
    cancelada: false,
  };
  const c = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-01-01",
    situacao: "Em execução" as "Em execução" | "Cancelada",
    usuario: { id, ativo: true, administrador: false, gestor: false },
    papeis: ["Integrante da equipe"] as ("Integrante da equipe" | "Cliente" | "Gestor da obra")[],
  };
  const s: ServicosReservasMaterial = {
    obras: { consultarContexto: async () => c, listarContextos: async () => [c] },
    plano: {
      consultarReferenciasEap: async () => ({ tipo: "AcessoNegado" }),
      consultarIndicadores: async () => ({ tipo: "AcessoNegado" }),
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: {
          codigoObra: "OBRA",
          etapas: [],
          atividades: [atividade],
          dependencias: [],
          marcos: [],
        },
      }),
    },
    referencias: {
      registrar: async () => {
        referencias++;
      },
    },
    repo: {
      transacionar: async (f) => {
        const antes = structuredClone(reservas),
          ref = referencias;
        try {
          return await f();
        } catch (e) {
          reservas = antes;
          referencias = ref;
          throw e;
        }
      },
      hoje: () => hoje,
      imprimir: (d) => JSON.stringify(d),
      expirar: async () => {},
      comando: async (chave) => reservas.find((r) => r.chaveComando === chave),
      buscar: async (obra, reservaId) =>
        reservas.find((r) => r.obraCodigo === obra && r.id === reservaId),
      listar: async () => reservas,
      historico: async () => [],
      materialDeposito: async () => true,
      disponivel: async () =>
        decimal4(
          100000n -
            reservas
              .filter((r) => ["Ativa", "Parcialmente atendida"].includes(r.situacao))
              .reduce(
                (n, r) => n + unidades4(r.quantidadeReservada) - unidades4(r.quantidadeAtendida),
                0n,
              ),
        ),
      inserir: async (obraCodigo, responsavelId, d, impressao) => {
        const r: ReservaMaterial = {
          id: d.chaveComando,
          obraCodigo,
          responsavelId,
          depositoId: d.depositoId,
          materialId: d.materialId,
          atividadeId: d.atividadeId,
          quantidadeReservada: d.quantidade,
          quantidadeAtendida: "0",
          validade: d.validade,
          situacao: "Ativa",
          versao: 1,
          chaveComando: d.chaveComando,
          impressao,
        };
        reservas.push(r);
        return r;
      },
      cancelar: async (r) => {
        r.situacao = "Cancelada";
        r.versao++;
        return r;
      },
    },
  };
  return {
    s,
    c,
    atividade,
    reservas: () => reservas,
    referencias: () => referencias,
    mudarHoje: (d: string) => {
      hoje = d;
    },
  };
}
describe("UC-MAT-03", () => {
  test("reserva somente o disponível e registra referência da atividade sem baixar o físico", async () => {
    const t = preparar();
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("Sucesso");
    expect(await t.s.repo.disponivel(id, id)).toBe("7.8750");
    expect(t.referencias()).toBe(1);
    expect(
      (
        await reservarMaterial(t.s, u, "OBRA", {
          ...entrada(),
          chaveComando: outro,
          quantidade: "8",
        })
      ).tipo,
    ).toBe("SaldoInsuficiente");
    expect(t.reservas()).toHaveLength(1);
  });
  test("idempotência não duplica reserva e recusa chave divergente", async () => {
    const t = preparar();
    await reservarMaterial(t.s, u, "OBRA", entrada());
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("Sucesso");
    expect(t.reservas()).toHaveLength(1);
    expect(t.referencias()).toBe(1);
    expect((await reservarMaterial(t.s, u, "OBRA", { ...entrada(), quantidade: "2" })).tipo).toBe(
      "Conflito",
    );
  });
  test("cancelamento libera somente o restante e preserva quantidade atendida", async () => {
    const t = preparar();
    await reservarMaterial(t.s, u, "OBRA", entrada());
    const r = t.reservas()[0]!;
    r.situacao = "Parcialmente atendida";
    r.quantidadeAtendida = "1";
    expect((await cancelarReservaMaterial(t.s, u, "OBRA", id, { versao: 1 })).tipo).toBe("Sucesso");
    expect(r.quantidadeAtendida).toBe("1");
    expect(await t.s.repo.disponivel(id, id)).toBe("10.0000");
    expect((await cancelarReservaMaterial(t.s, u, "OBRA", id, { versao: 1 })).tipo).toBe("Sucesso");
  });
  test("versão antiga não cancela e reserva atendida não é reaberta", async () => {
    const t = preparar();
    await reservarMaterial(t.s, u, "OBRA", entrada());
    expect((await cancelarReservaMaterial(t.s, u, "OBRA", id, { versao: 2 })).tipo).toBe(
      "Conflito",
    );
    t.reservas()[0]!.situacao = "Atendida";
    expect((await cancelarReservaMaterial(t.s, u, "OBRA", id, { versao: 1 })).tipo).toBe(
      "Conflito",
    );
  });
  test("Cliente consulta, mas não reserva nem cancela", async () => {
    const t = preparar();
    t.c.papeis = ["Cliente"];
    expect((await consultarReservasMaterial(t.s, u, "OBRA")).tipo).toBe("Sucesso");
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("SemPermissao");
    expect((await cancelarReservaMaterial(t.s, u, "OBRA", id, { versao: 1 })).tipo).toBe(
      "SemPermissao",
    );
  });
  test("Gestor da obra exige perfil; conta inativa e obra encerrada bloqueiam escrita", async () => {
    const t = preparar();
    t.c.papeis = ["Gestor da obra"];
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("SemPermissao");
    t.c.usuario.gestor = true;
    t.c.usuario.ativo = false;
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("SemPermissao");
    t.c.usuario.ativo = true;
    t.c.situacao = "Cancelada";
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("ObraEncerrada");
  });
  test("atividade cancelada, material/depósito inválido e validade passada são recusados", async () => {
    const t = preparar();
    t.atividade.cancelada = true;
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("RegraNegocio");
    t.atividade.cancelada = false;
    t.s.repo.materialDeposito = async () => false;
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("RegraNegocio");
    expect(
      (await reservarMaterial(t.s, u, "OBRA", { ...entrada(), validade: "2026-11-25" })).tipo,
    ).toBe("CamposInvalidos");
  });
  test("expiração é solicitada antes da consulta de saldo e antes da listagem", async () => {
    const t = preparar();
    const chamadas: string[] = [];
    t.s.repo.expirar = async () => {
      chamadas.push("expirar");
    };
    t.s.repo.disponivel = async () => {
      chamadas.push("saldo");
      return "10";
    };
    await reservarMaterial(t.s, u, "OBRA", entrada());
    expect(chamadas).toEqual(["expirar", "saldo"]);
    chamadas.length = 0;
    await consultarReservasMaterial(t.s, u, "OBRA");
    expect(chamadas).toEqual(["expirar"]);
  });
  test("falha no vínculo com Planejamento reverte reserva", async () => {
    const t = preparar();
    t.s.referencias.registrar = async () => {
      throw new Error("Destino recusou");
    };
    expect((await reservarMaterial(t.s, u, "OBRA", entrada())).tipo).toBe("FalhaAoGravar");
    expect(t.reservas()).toHaveLength(0);
  });
});
