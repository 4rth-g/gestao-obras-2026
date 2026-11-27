import { describe, expect, it } from "@jest/globals";

import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

import type { ContextoObraPlanejamento } from "../../obras/api.ts";

import {
  alocarItem,
  type ConsultaAlocacaoObras,
  type ConsultaAlocacaoPlanejamento,
} from "./alocar-item.ts";

import type {
  NovaAlocacao,
  RepositorioAlocacao,
  ResultadoGravacaoAlocacao,
} from "./repositorio-agenda.ts";

const usuario: UsuarioAutenticado = {
  id: "123e4567-e89b-42d3-a456-426614174002",
  nome: "Gestor",
  email: null,
  perfis: ["gestor"],
};

const entrada = {
  itemId: "123e4567-e89b-42d3-a456-426614174000",
  obraCodigo: "OBR-2026-001",
  atividadeId: "123e4567-e89b-42d3-a456-426614174001",
  inicio: "2026-11-28T08:00:00-03:00",
  fim: "2026-11-28T12:00:00-03:00",
};

const contexto: ContextoObraPlanejamento = {
  codigo: entrada.obraCodigo,
  nome: "Obra de teste",
  inicioPrevisto: "2026-11-01",
  terminoPrevisto: "2026-12-31",
  situacao: "Em execução",
  usuario: {
    id: usuario.id,
    ativo: true,
    administrador: false,
    gestor: true,
  },
  papeis: ["Gestor da obra"],
};

function obras(dados: ContextoObraPlanejamento = contexto): ConsultaAlocacaoObras {
  return {
    consultarContexto: async () => dados,
    listarContextos: async () => [dados],
  };
}

function planejamento(cancelada = false): ConsultaAlocacaoPlanejamento {
  return {
    consultarReferenciasEap: async () => ({
      tipo: "ReferenciasDisponibilizadas",
      etapas: [],
      atividades: [
        {
          id: entrada.atividadeId,
          codigo: "ATV-001",
          etapaId: "123e4567-e89b-42d3-a456-426614174003",
          nome: "Atividade de teste",
          cancelada,
        },
      ],
    }),

    consultarPlano: async () => {
      throw new Error("Consulta não utilizada neste teste.");
    },

    consultarIndicadores: async () => {
      throw new Error("Consulta não utilizada neste teste.");
    },
  };
}

function repositorio(
  resultado: ResultadoGravacaoAlocacao = {
    tipo: "Criada",
    id: "alocacao-01",
    reservaSubstituidaId: null,
  },
) {
  const gravacoes: NovaAlocacao[] = [];

  const agenda: RepositorioAlocacao = {
    transacionar: async (operacao) => operacao(),

    criarAlocacao: async (dados) => {
      gravacoes.push(dados);
      return resultado;
    },
  };

  return { agenda, gravacoes };
}

// UC-FER-03 / RF-FER-04 e RF-FER-05.
describe("alocarItem", () => {
  it("permite alocação válida sem operador", async () => {
    const { agenda, gravacoes } = repositorio();

    const resultado = await alocarItem(entrada, usuario, agenda, obras(), planejamento());

    expect(resultado).toEqual({
      tipo: "Alocada",
      id: "alocacao-01",
      reservaSubstituidaId: null,
    });

    expect(gravacoes).toHaveLength(1);
    expect(gravacoes[0]?.autorId).toBe(usuario.id);
  });

  it("rejeita usuário sem autenticação", async () => {
    const { agenda, gravacoes } = repositorio();

    expect(await alocarItem(entrada, undefined, agenda, obras(), planejamento())).toEqual({
      tipo: "SemPermissao",
    });

    expect(gravacoes).toHaveLength(0);
  });

  it("rejeita integrante sem autorização de gestor", async () => {
    const { agenda, gravacoes } = repositorio();

    expect(
      await alocarItem(
        entrada,
        usuario,
        agenda,
        obras({
          ...contexto,
          papeis: ["Integrante da equipe"],
        }),
        planejamento(),
      ),
    ).toEqual({ tipo: "SemPermissao" });

    expect(gravacoes).toHaveLength(0);
  });

  it("rejeita alocação em obra concluída", async () => {
    const { agenda, gravacoes } = repositorio();

    expect(
      await alocarItem(
        entrada,
        usuario,
        agenda,
        obras({
          ...contexto,
          situacao: "Concluída",
        }),
        planejamento(),
      ),
    ).toEqual({ tipo: "ObraEncerrada" });

    expect(gravacoes).toHaveLength(0);
  });

  it("rejeita atividade cancelada", async () => {
    const { agenda, gravacoes } = repositorio();

    expect(await alocarItem(entrada, usuario, agenda, obras(), planejamento(true))).toEqual({
      tipo: "AtividadeInvalida",
    });

    expect(gravacoes).toHaveLength(0);
  });

  it("rejeita intervalo inválido", async () => {
    const { agenda, gravacoes } = repositorio();

    expect(
      await alocarItem(
        {
          ...entrada,
          fim: entrada.inicio,
        },
        usuario,
        agenda,
        obras(),
        planejamento(),
      ),
    ).toEqual({
      tipo: "DadosInvalidos",
      campos: ["intervalo"],
    });

    expect(gravacoes).toHaveLength(0);
  });

  it("não aceita operador sem validação pelo PES", async () => {
    const { agenda, gravacoes } = repositorio();

    expect(
      await alocarItem(
        {
          ...entrada,
          operadorId: usuario.id,
        },
        usuario,
        agenda,
        obras(),
        planejamento(),
      ),
    ).toEqual({
      tipo: "IntegracaoPessoasIndisponivel",
    });

    expect(gravacoes).toHaveLength(0);
  });

  it("propaga conflito informado pelo repositório", async () => {
    const conflito: ResultadoGravacaoAlocacao = {
      tipo: "Conflito",
      conflito: {
        tipo: "reserva",
        inicio: entrada.inicio,
        fim: entrada.fim,
      },
    };

    const { agenda } = repositorio(conflito);

    expect(await alocarItem(entrada, usuario, agenda, obras(), planejamento())).toEqual(conflito);
  });

  it("retorna a referência da reserva substituída", async () => {
    const { agenda } = repositorio({
      tipo: "Criada",
      id: "alocacao-01",
      reservaSubstituidaId: "reserva-01",
    });

    expect(await alocarItem(entrada, usuario, agenda, obras(), planejamento())).toEqual({
      tipo: "Alocada",
      id: "alocacao-01",
      reservaSubstituidaId: "reserva-01",
    });
  });
});
