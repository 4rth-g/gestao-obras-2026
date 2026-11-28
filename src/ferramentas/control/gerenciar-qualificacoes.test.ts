import { expect, test } from "@jest/globals";

import { gerenciarQualificacao } from "./gerenciar-qualificacoes.ts";

import type {
  RepositorioQualificacoes,
  ConsultaQualificacoesPES,
} from "./repositorio-qualificacoes.ts";

const itemId = "123e4567-e89b-42d3-a456-426614174000";
const entrada = { qualificacaoId: "OPERAR-BETONEIRA" };

function criarRepositorio(): RepositorioQualificacoes {
  const qualificacoes = new Set<string>();

  return {
    buscarTipoItem: async () => "equipamento",

    incluir: async (_id, qualificacaoId) => {
      if (qualificacoes.has(qualificacaoId)) return false;
      qualificacoes.add(qualificacaoId);
      return true;
    },

    remover: async (_id, qualificacaoId) => qualificacoes.delete(qualificacaoId),

    listar: async () => [...qualificacoes],
  };
}

const pes: ConsultaQualificacoesPES = {
  existeQualificacao: async () => true,
};

// UC-FER-01 / RF-FER-02
test("inclui qualificacao exigida", async () => {
  const resultado = await gerenciarQualificacao(
    "incluir",
    itemId,
    entrada,
    criarRepositorio(),
    pes,
  );

  expect(resultado.tipo).toBe("Incluida");
});

test("rejeita qualificacao duplicada", async () => {
  const repositorio = criarRepositorio();

  await gerenciarQualificacao("incluir", itemId, entrada, repositorio, pes);

  const resultado = await gerenciarQualificacao("incluir", itemId, entrada, repositorio, pes);

  expect(resultado.tipo).toBe("JaExigida");
});

test("remove qualificacao exigida", async () => {
  const repositorio = criarRepositorio();

  await gerenciarQualificacao("incluir", itemId, entrada, repositorio, pes);

  const resultado = await gerenciarQualificacao("remover", itemId, entrada, repositorio);

  expect(resultado.tipo).toBe("Removida");
});

test("rejeita qualificacao para ferramenta", async () => {
  const repositorio = criarRepositorio();
  repositorio.buscarTipoItem = async () => "ferramenta";

  const resultado = await gerenciarQualificacao("incluir", itemId, entrada, repositorio, pes);

  expect(resultado.tipo).toBe("NaoEquipamento");
});

test("rejeita inclusao sem consulta PES", async () => {
  const resultado = await gerenciarQualificacao("incluir", itemId, entrada, criarRepositorio());

  expect(resultado.tipo).toBe("IntegracaoIndisponivel");
});

test("rejeita qualificacao inexistente em PES", async () => {
  const resultado = await gerenciarQualificacao("incluir", itemId, entrada, criarRepositorio(), {
    existeQualificacao: async () => false,
  });

  expect(resultado.tipo).toBe("QualificacaoInexistente");
});
