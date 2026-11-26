import { test, expect } from "@jest/globals";

import { esquemaCadastroItemMaquinario, esquemaItemMaquinario } from "./esquema-item-maquinario.ts";

const assert = {
  equal(atual: unknown, esperado: unknown) {
    expect(atual).toBe(esperado);
  },

  deepEqual(atual: unknown, esperado: unknown) {
    expect(atual).toEqual(esperado);
  },

  ok(valor: unknown) {
    expect(valor).toBeTruthy();
  },
};

const dadosValidos = {
  descricao: "Betoneira",
  categoria: "Equipamentos",
  tipo: "equipamento",
  origem: "proprio",
  identificacao: "PAT-001",
  diaria: 80,
};

test("cadastro nao exige codigo", () => {
  const resultado = esquemaCadastroItemMaquinario.safeParse(dadosValidos);

  assert.equal(resultado.success, true);
});

test("item cadastrado exige codigo e ativo", () => {
  const semCodigo = esquemaItemMaquinario.safeParse(dadosValidos);

  const completo = esquemaItemMaquinario.safeParse({
    ...dadosValidos,
    codigo: "FER-001",
    ativo: true,
  });

  assert.equal(semCodigo.success, false);
  assert.equal(completo.success, true);
});

test("equipamento exige identificacao", () => {
  const resultado = esquemaCadastroItemMaquinario.safeParse({
    ...dadosValidos,
    identificacao: undefined,
  });

  assert.equal(resultado.success, false);
});

test("item proprio exige diaria nao negativa", () => {
  const semDiaria = esquemaCadastroItemMaquinario.safeParse({
    ...dadosValidos,
    diaria: undefined,
  });

  const diariaZero = esquemaCadastroItemMaquinario.safeParse({
    ...dadosValidos,
    diaria: 0,
  });

  const diariaNegativa = esquemaCadastroItemMaquinario.safeParse({
    ...dadosValidos,
    diaria: -10,
  });

  assert.equal(semDiaria.success, false);
  assert.equal(diariaZero.success, true);
  assert.equal(diariaNegativa.success, false);
});

test("item locado exige itemPedidoId", () => {
  const resultado = esquemaCadastroItemMaquinario.safeParse({
    descricao: "Betoneira",
    categoria: "Equipamentos",
    tipo: "equipamento",
    origem: "locado",
    identificacao: "PAT-002",
  });

  assert.equal(resultado.success, false);

  if (!resultado.success) {
    assert.ok(resultado.error.issues.some((erro) => erro.path.includes("itemPedidoId")));
  }
});

test("item locado aceita itemPedidoId valido", () => {
  const resultado = esquemaCadastroItemMaquinario.safeParse({
    descricao: "Betoneira",
    categoria: "Equipamentos",
    tipo: "equipamento",
    origem: "locado",
    identificacao: "PAT-002",
    itemPedidoId: "123e4567-e89b-42d3-a456-426614174000",
  });

  assert.equal(resultado.success, true);
});

test("item proprio nao aceita itemPedidoId", () => {
  const resultado = esquemaCadastroItemMaquinario.safeParse({
    descricao: "Betoneira",
    categoria: "Equipamentos",
    tipo: "equipamento",
    origem: "proprio",
    identificacao: "PAT-003",
    diaria: 80,
    itemPedidoId: "123e4567-e89b-42d3-a456-426614174000",
  });

  assert.equal(resultado.success, false);
});

// UC-FER-01 / RF-FER-01:
// Impedir alteração silenciosa da diária no PostgreSQL.
test.each([0.001, 80.999, 100_000_000_000_000])(
  "rejeita diaria imprecisa ou fora do limite: %s",
  (diaria) => {
    const resultado = esquemaCadastroItemMaquinario.safeParse({
      descricao: "Betoneira",
      categoria: "Equipamentos",
      tipo: "equipamento",
      origem: "proprio",
      identificacao: "PAT-001",
      diaria,
    });

    expect(resultado.success).toBe(false);
  },
);

test("aceita diaria com duas casas decimais", () => {
  const resultado = esquemaCadastroItemMaquinario.safeParse({
    descricao: "Betoneira",
    categoria: "Equipamentos",
    tipo: "equipamento",
    origem: "proprio",
    identificacao: "PAT-001",
    diaria: 80.29,
  });

  expect(resultado.success).toBe(true);
});
