import { describe, expect, it } from "@jest/globals";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  REPOSITORIO_ITENS_MAQUINARIO,
  type RepositorioItensMaquinario,
} from "../../control/repositorio-itens-maquinario.ts";

import { ItensMaquinarioController } from "./itens-maquinario.controller.ts";

import { CONSULTA_ITENS_MAQUINARIO } from "../../control/repositorio-listagem-itens.ts";

function repositorioEmMemoria(): RepositorioItensMaquinario {
  const identificacoes = new Set<string>();
  let numero = 0;

  return {
    existeComIdentificacao: async (identificacao) => identificacoes.has(identificacao),

    cadastrar: async (dados) => {
      if (dados.identificacao) {
        identificacoes.add(dados.identificacao);
      }

      numero++;
      return `item-${numero}`;
    },
  };
}

async function criarController() {
  const modulo = await Test.createTestingModule({
    controllers: [ItensMaquinarioController],
    providers: [
      {
        provide: REPOSITORIO_ITENS_MAQUINARIO,
        useValue: repositorioEmMemoria(),
      },
      {
        // UC-FER-01 / T-FER-1 — Consulta simulada.
        provide: CONSULTA_ITENS_MAQUINARIO,
        useValue: {
          listar: async () => [],
        },
      },
    ],
  }).compile();

  return modulo.get(ItensMaquinarioController);
}

const corpoValido = {
  descricao: "Betoneira eletrica",
  categoria: "Maquinas",
  tipo: "equipamento",
  origem: "proprio",
  identificacao: "BET-001",
  diaria: 150,
};

describe("ItensMaquinarioController", () => {
  it("cadastra item valido", async () => {
    const controller = await criarController();

    const resultado = await controller.cadastrar(corpoValido);

    expect(resultado).toEqual({
      tipo: "Cadastrado",
      id: "item-1",
    });
  });

  it("rejeita identificacao duplicada com 409", async () => {
    const controller = await criarController();

    await controller.cadastrar(corpoValido);

    await expect(controller.cadastrar(corpoValido)).rejects.toBeInstanceOf(ConflictException);
  });

  it("rejeita dados invalidos com 400", async () => {
    const controller = await criarController();

    await expect(
      controller.cadastrar({
        ...corpoValido,
        descricao: "AB",
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("lista itens cadastrados", async () => {
    const controller = await criarController();

    const resultado = await controller.listar({});

    expect(resultado).toEqual([]);
  });

  // UC-FER-01 / T-FER-1 — Rejeitar filtros inválidos.
  it("retorna 400 para filtro de tipo invalido", async () => {
    const controller = await criarController();

    await expect(controller.listar({ tipo: "veiculo" })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
