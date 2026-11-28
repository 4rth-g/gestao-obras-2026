import type { ConsultaLocacao } from "./consulta-locacao.ts";
import { test, expect } from "@jest/globals";

import { cadastrarItemMaquinario } from "./cadastrar-item-maquinario.ts";

import { IdentificacaoDuplicadaError } from "./repositorio-itens-maquinario.ts";

import type { RepositorioItensMaquinario } from "./repositorio-itens-maquinario";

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

const itemPedidoId = "123e4567-e89b-42d3-a456-426614174000";

const dadosLocados = {
  descricao: "Betoneira locada",
  categoria: "Equipamentos",
  tipo: "equipamento",
  origem: "locado",
  identificacao: "LOC-001",
  itemPedidoId,
};

function criarRepositorioFalso(identificacaoEmUso = false) {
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
  const { repositorio, chamadas } = criarRepositorioFalso(false);

  const resultado = await cadastrarItemMaquinario(dadosValidos, repositorio);

  assert.deepEqual(resultado, {
    tipo: "Cadastrado",
    id: "item-123",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 1);
});

test("rejeita identificacao em uso", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso(true);

  const resultado = await cadastrarItemMaquinario(dadosValidos, repositorio);

  assert.deepEqual(resultado, {
    tipo: "IdentificacaoEmUso",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 0);
});

test("rejeita dados invalidos sem consultar banco", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  const resultado = await cadastrarItemMaquinario(
    {
      ...dadosValidos,
      descricao: "AB",
    },
    repositorio,
  );

  assert.equal(resultado.tipo, "DadosInvalidos");

  assert.equal(chamadas.consultas, 0);
  assert.equal(chamadas.cadastros, 0);
});

test("retorna erro interno quando o repositorio falha", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  repositorio.cadastrar = async () => {
    chamadas.cadastros++;
    throw new Error("Banco indisponivel");
  };

  const resultado = await cadastrarItemMaquinario(dadosValidos, repositorio);

  assert.deepEqual(resultado, {
    tipo: "ErroInterno",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 1);
});

test("rejeita identificacao duplicada durante gravacao", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso(false);

  repositorio.cadastrar = async () => {
    chamadas.cadastros++;
    throw new IdentificacaoDuplicadaError();
  };

  const resultado = await cadastrarItemMaquinario(dadosValidos, repositorio);

  assert.deepEqual(resultado, {
    tipo: "IdentificacaoEmUso",
  });

  assert.equal(chamadas.consultas, 1);
  assert.equal(chamadas.cadastros, 1);
});

test("cadastra item locado quando COM aprova", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  const consulta: ConsultaLocacao = {
    async verificarItemPedido(id) {
      assert.equal(id, itemPedidoId);
      return { tipo: "Elegivel" };
    },
  };

  const resultado = await cadastrarItemMaquinario(dadosLocados, repositorio, consulta);

  assert.deepEqual(resultado, {
    tipo: "Cadastrado",
    id: "item-123",
  });

  assert.equal(chamadas.cadastros, 1);
});

test("rejeita item locado com pedido inexistente", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  const consulta: ConsultaLocacao = {
    async verificarItemPedido() {
      return { tipo: "NaoEncontrado" };
    },
  };

  const resultado = await cadastrarItemMaquinario(dadosLocados, repositorio, consulta);

  assert.deepEqual(resultado, {
    tipo: "DadosInvalidos",
    campos: ["itemPedidoId"],
  });

  assert.equal(chamadas.cadastros, 0);
});

test("rejeita item locado com pedido nao elegivel", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  const consulta: ConsultaLocacao = {
    async verificarItemPedido() {
      return { tipo: "NaoElegivel" };
    },
  };

  const resultado = await cadastrarItemMaquinario(dadosLocados, repositorio, consulta);

  assert.deepEqual(resultado, {
    tipo: "DadosInvalidos",
    campos: ["itemPedidoId"],
  });

  assert.equal(chamadas.cadastros, 0);
});

test("UC-FER-01: nao cadastra locado sem consulta COM", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  const resultado = await cadastrarItemMaquinario(dadosLocados, repositorio);

  assert.deepEqual(resultado, {
    tipo: "ErroInterno",
  });

  assert.equal(chamadas.consultas, 0);
  assert.equal(chamadas.cadastros, 0);
});

test("UC-FER-01: nao cadastra locado se COM falhar", async () => {
  const { repositorio, chamadas } = criarRepositorioFalso();

  const consulta: ConsultaLocacao = {
    async verificarItemPedido() {
      throw new Error("COM indisponivel");
    },
  };

  const resultado = await cadastrarItemMaquinario(dadosLocados, repositorio, consulta);

  assert.deepEqual(resultado, {
    tipo: "ErroInterno",
  });

  assert.equal(chamadas.consultas, 0);
  assert.equal(chamadas.cadastros, 0);
});
