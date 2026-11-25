
import test from "node:test";
import assert from "node:assert/strict";

import { cadastrarItemMaquinario } from
  "./cadastrar-item-maquinario.ts";

import type { RepositorioItensMaquinario } from
  "./repositorio-itens-maquinario";


const dadosValidos = {
  descricao: "Betoneira",
  categoria: "Equipamentos",
  tipo: "equipamento",
  origem: "proprio",
  identificacao: "PAT-001",
  diaria: 80,
};


function criarRepositorioFalso(
  identificacaoEmUso = false
) {
  const chamadas = {
    consultas: 0,
    cadastros: 0,
  };

  const repositorio: RepositorioItensMaquinario = {
    async existeComIdentificacao() {
      chamadas.consultas++;
      return identificacaoEmUso;
    },

    async cadastrar() {
      chamadas.cadastros++;
      return "item-123";
    },
  };

  return { repositorio, chamadas };
}


test("cadastra item com identificacao disponivel", async () => {
  const { repositorio, chamadas } =
    criarRepositorioFalso(false);

  const resultado = await cadastrarItemMaquinario(
    dadosValidos,
    repositorio
  );

  assert.deepEqual(resultado, {
    tipo: "Cadastrado",
    id: "item-123",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 1);
});


test("rejeita identificacao em uso", async () => {
  const { repositorio, chamadas } =
    criarRepositorioFalso(true);

  const resultado = await cadastrarItemMaquinario(
    dadosValidos,
    repositorio
  );

  assert.deepEqual(resultado, {
    tipo: "IdentificacaoEmUso",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 0);
});


test("rejeita dados invalidos sem consultar banco", async () => {
  const { repositorio, chamadas } =
    criarRepositorioFalso();

  const resultado = await cadastrarItemMaquinario(
    {
      ...dadosValidos,
      descricao: "AB",
    },
    repositorio
  );

  assert.equal(resultado.tipo, "DadosInvalidos");

  assert.equal(chamadas.consultas, 0);
  assert.equal(chamadas.cadastros, 0);
});


test("retorna erro interno quando o repositorio falha", async () => {
  const { repositorio, chamadas } =
    criarRepositorioFalso();

  repositorio.cadastrar = async () => {
    chamadas.cadastros++;
    throw new Error("Banco indisponivel");
  };

  const resultado = await cadastrarItemMaquinario(
    dadosValidos,
    repositorio
  );

  assert.deepEqual(resultado, {
    tipo: "ErroInterno",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 1);
});
