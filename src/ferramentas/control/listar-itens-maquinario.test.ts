import { expect, test } from "@jest/globals";
import { listarItensMaquinario } from "./listar-itens-maquinario.ts";

import type { ConsultaItensMaquinario } from "./repositorio-listagem-itens.ts";

import type { ItemResumoMaquinario } from "../entity/esquema-listagem-itens.ts";

const itens: ItemResumoMaquinario[] = [
  {
    id: "item-1",
    codigo: "FER-2026-00001",
    descricao: "Betoneira",
    categoria: "Maquinas",
    tipo: "equipamento",
    origem: "proprio",
    identificacao: "PAT-001",
    diariaCentavos: 8000,
    ativo: true,
    situacao: "Disponível",
  },
  {
    id: "item-2",
    codigo: "FER-2026-00002",
    descricao: "Carrinho de mao",
    categoria: "Manuais",
    tipo: "ferramenta",
    origem: "proprio",
    identificacao: null,
    diariaCentavos: 2000,
    ativo: true,
    situacao: "Disponível",
  },
];

const consulta: ConsultaItensMaquinario = {
  async listar(filtros) {
    return itens.filter(
      (item) =>
        (!filtros.tipo || item.tipo === filtros.tipo) &&
        (!filtros.categoria || item.categoria === filtros.categoria) &&
        (!filtros.situacao || item.situacao === filtros.situacao),
    );
  },
};

// UC-FER-01 / T-FER-1: listagem completa.
test("lista todos os itens sem filtros", async () => {
  const resultado = await listarItensMaquinario({}, consulta);

  expect(resultado.tipo).toBe("ItensListados");

  if (resultado.tipo === "ItensListados") {
    expect(resultado.itens).toHaveLength(2);
  }
});

// UC-FER-01 / T-FER-1: filtros por tipo e categoria.
test("filtra itens por tipo e categoria", async () => {
  const resultado = await listarItensMaquinario(
    { tipo: "equipamento", categoria: "Maquinas" },
    consulta,
  );

  expect(resultado.tipo).toBe("ItensListados");

  if (resultado.tipo === "ItensListados") {
    expect(resultado.itens.map((item) => item.codigo)).toEqual(["FER-2026-00001"]);
  }
});

test("rejeita filtro de tipo invalido", async () => {
  const resultado = await listarItensMaquinario({ tipo: "veiculo" }, consulta);

  expect(resultado).toEqual({
    tipo: "DadosInvalidos",
    campos: ["tipo"],
  });
});

test("propaga filtro de situação e rejeita valor desconhecido", async () => {
  expect(await listarItensMaquinario({ situacao: "Reservado" }, consulta)).toEqual({
    tipo: "ItensListados",
    itens: [],
  });
  expect(await listarItensMaquinario({ situacao: "Disponível" }, consulta)).toEqual({
    tipo: "ItensListados",
    itens,
  });
  expect(await listarItensMaquinario({ situacao: "fictícia" }, consulta)).toEqual({
    tipo: "DadosInvalidos",
    campos: ["situacao"],
  });
});
