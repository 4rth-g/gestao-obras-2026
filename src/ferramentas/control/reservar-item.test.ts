import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

import {
  reservarItem,
  type ConsultaReservaObras,
  type ConsultaReservaPlanejamento,
} from "./reservar-item.ts";

import type { RepositorioAgenda } from "./repositorio-agenda.ts";

const itemId = "123e4567-e89b-42d3-a456-426614174000";
const atividadeId = "123e4567-e89b-42d3-a456-426614174001";

const entrada = {
  itemId,
  obraCodigo: "OBR-00001",
  atividadeId,
  inicio: "2026-12-01T08:00:00Z",
  fim: "2026-12-01T12:00:00Z",
};

const usuario: UsuarioAutenticado = {
  id: "123e4567-e89b-42d3-a456-426614174002",
  nome: "Integrante",
  email: "integrante@exemplo.com",
  perfis: ["padrao"],
};

function consultarObra(
  papeis: string[] = ["Integrante da equipe"],
  ativo = true,
): ConsultaReservaObras {
  return {
    consultarContexto: async () => ({
      usuario: { ativo },
      papeis,
    }),
  } as unknown as ConsultaReservaObras;
}

function consultarAtividades(cancelada = false): ConsultaReservaPlanejamento {
  return {
    consultarReferenciasEap: async () => ({
      tipo: "ReferenciasDisponibilizadas",
      atividades: [{ id: atividadeId, cancelada }],
      etapas: [],
    }),
  } as unknown as ConsultaReservaPlanejamento;
}

function repositorio(
  resultado: Awaited<ReturnType<RepositorioAgenda["criarReserva"]>> = {
    tipo: "Criada",
    id: "reserva-01",
  },
): RepositorioAgenda {
  return {
    transacionar: async (operacao) => operacao(),
    criarReserva: async () => resultado,
  };
}

describe("UC-FER-02 — Reservar item", () => {
  it("permite reservar item em atividade válida", async () => {
    const resultado = await reservarItem(
      entrada,
      usuario,
      repositorio(),
      consultarObra(),
      consultarAtividades(),
    );

    expect(resultado).toEqual({
      tipo: "Reservada",
      id: "reserva-01",
    });
  });

  it("rejeita usuário sem vínculo autorizado", async () => {
    const resultado = await reservarItem(
      entrada,
      usuario,
      repositorio(),
      consultarObra(["Cliente"]),
      consultarAtividades(),
    );

    expect(resultado).toEqual({ tipo: "SemPermissao" });
  });

  it("rejeita vínculo inativo", async () => {
    const resultado = await reservarItem(
      entrada,
      usuario,
      repositorio(),
      consultarObra(["Integrante da equipe"], false),
      consultarAtividades(),
    );

    expect(resultado).toEqual({ tipo: "SemPermissao" });
  });

  it("rejeita atividade cancelada", async () => {
    const resultado = await reservarItem(
      entrada,
      usuario,
      repositorio(),
      consultarObra(),
      consultarAtividades(true),
    );

    expect(resultado).toEqual({ tipo: "AtividadeInvalida" });
  });

  it("rejeita intervalo inválido", async () => {
    const resultado = await reservarItem(
      { ...entrada, fim: entrada.inicio },
      usuario,
      repositorio(),
      consultarObra(),
      consultarAtividades(),
    );

    expect(resultado).toEqual({
      tipo: "DadosInvalidos",
      campos: ["intervalo"],
    });
  });

  it("rejeita conflito identificado pelo repositório", async () => {
    const resultado = await reservarItem(
      entrada,
      usuario,
      repositorio({ tipo: "Conflito" }),
      consultarObra(),
      consultarAtividades(),
    );

    expect(resultado).toEqual({ tipo: "Conflito" });
  });

  it("rejeita item inativo", async () => {
    const resultado = await reservarItem(
      entrada,
      usuario,
      repositorio({ tipo: "ItemInativo" }),
      consultarObra(),
      consultarAtividades(),
    );

    expect(resultado).toEqual({ tipo: "ItemInativo" });
  });
});
