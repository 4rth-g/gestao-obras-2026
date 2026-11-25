
import test from "node:test";
import assert from "node:assert/strict";

import {
  esquemaCadastroItemMaquinario,
  esquemaItemMaquinario,
} from "./esquema-item-maquinario.ts";

const dadosValidos = {
  descricao: "Betoneira",
  categoria: "Equipamentos",
  tipo: "equipamento",
  origem: "proprio",
  identificacao: "PAT-001",
  diaria: 80,
};

test("cadastro nao exige codigo", () => {
  const resultado =
    esquemaCadastroItemMaquinario.safeParse(dadosValidos);

  assert.equal(resultado.success, true);
});

test("item cadastrado exige codigo e ativo", () => {
  const semCodigo =
    esquemaItemMaquinario.safeParse(dadosValidos);

  const completo = esquemaItemMaquinario.safeParse({
    ...dadosValidos,
    codigo: "FER-001",
    ativo: true,
  });

  assert.equal(semCodigo.success, false);
  assert.equal(completo.success, true);
});

test("equipamento exige identificacao", () => {
  const resultado =
    esquemaCadastroItemMaquinario.safeParse({
      ...dadosValidos,
      identificacao: undefined,
    });

  assert.equal(resultado.success, false);
});

test("item proprio exige diaria nao negativa", () => {
  const semDiaria =
    esquemaCadastroItemMaquinario.safeParse({
      ...dadosValidos,
      diaria: undefined,
    });

  const diariaZero =
    esquemaCadastroItemMaquinario.safeParse({
      ...dadosValidos,
      diaria: 0,
    });

  const diariaNegativa =
    esquemaCadastroItemMaquinario.safeParse({
      ...dadosValidos,
      diaria: -10,
    });

  assert.equal(semDiaria.success, false);
  assert.equal(diariaZero.success, true);
  assert.equal(diariaNegativa.success, false);
});
