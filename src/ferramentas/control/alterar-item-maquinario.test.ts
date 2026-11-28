import { expect, test } from "@jest/globals";
import { alterarItemMaquinario } from "./alterar-item-maquinario.ts";
import type { RepositorioAlteracaoItens } from "./repositorio-alteracao-itens.ts";

const id = "123e4567-e89b-42d3-a456-426614174000";

const dadosValidos = {
  descricao: "Betoneira eletrica",
  categoria: "Maquinas",
  identificacao: "BET-002",
  diaria: 80.29,
  ativo: true,
};

function criarRepositorio(): RepositorioAlteracaoItens {
  return {
    buscarPorId: async () => ({
      tipo: "equipamento",
      origem: "proprio",
      identificacao: "BET-001",
      itemPedidoId: null,
    }),
    identificacaoEmOutroItem: async () => false,
    alterar: async () => {},
  };
}

// UC-FER-01 / RF-FER-01 — Alteração válida.
test("altera item valido", async () => {
  const resultado = await alterarItemMaquinario(id, dadosValidos, criarRepositorio());

  expect(resultado).toEqual({ tipo: "Alterado", id });
});

test("rejeita equipamento sem identificacao", async () => {
  const resultado = await alterarItemMaquinario(
    id,
    { ...dadosValidos, identificacao: null },
    criarRepositorio(),
  );

  expect(resultado).toEqual({
    tipo: "DadosInvalidos",
    campos: ["identificacao"],
  });
});

test("rejeita diaria com mais de duas casas", async () => {
  const resultado = await alterarItemMaquinario(
    id,
    { ...dadosValidos, diaria: 0.001 },
    criarRepositorio(),
  );

  expect(resultado).toEqual({
    tipo: "DadosInvalidos",
    campos: ["diaria"],
  });
});

test("rejeita identificacao utilizada por outro item", async () => {
  const repositorio = criarRepositorio();

  repositorio.identificacaoEmOutroItem = async () => true;

  const resultado = await alterarItemMaquinario(id, dadosValidos, repositorio);

  expect(resultado).toEqual({ tipo: "IdentificacaoEmUso" });
});

test("retorna NaoEncontrado para item inexistente", async () => {
  const repositorio = criarRepositorio();
  repositorio.buscarPorId = async () => null;

  const resultado = await alterarItemMaquinario(id, dadosValidos, repositorio);

  expect(resultado).toEqual({ tipo: "NaoEncontrado" });
});

test("impede mudar origem pela alteracao", async () => {
  const resultado = await alterarItemMaquinario(
    id,
    { ...dadosValidos, origem: "locado" },
    criarRepositorio(),
  );

  expect(resultado.tipo).toBe("DadosInvalidos");
});
