import { CONSULTA_IDENTIDADE_ATUAL } from "../../control/consulta-locacao.ts";
import { describe, expect, it } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  REPOSITORIO_ITENS_MAQUINARIO,
  type RepositorioItensMaquinario,
} from "../../control/repositorio-itens-maquinario.ts";
import { ItensMaquinarioController } from "./itens-maquinario.controller.ts";
import { CONSULTA_ITENS_MAQUINARIO } from "../../control/repositorio-listagem-itens.ts";
import { REPOSITORIO_ALTERACAO_ITENS } from "../../control/repositorio-alteracao-itens.ts";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { AUTORIZACAO_LISTAGEM_ITENS } from "../../control/autorizar-listagem-itens.ts";
import { REPOSITORIO_QUALIFICACOES } from "../../control/repositorio-qualificacoes.ts";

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
        provide: CONSULTA_IDENTIDADE_ATUAL,
        useValue: { consultar: async () => ({ ativo: true, perfis: ["gestor"] }) },
      },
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

      {
        provide: REPOSITORIO_ALTERACAO_ITENS,
        useValue: {
          buscarPorId: async () => ({
            tipo: "equipamento",
            origem: "proprio",
            identificacao: "BET-001",
            itemPedidoId: null,
          }),
          identificacaoEmOutroItem: async () => false,
          alterar: async () => {},
        },
      },
      {
        provide: AUTORIZACAO_LISTAGEM_ITENS,
        useValue: {
          consultarContexto: async () => undefined,
          listarContextos: async () => [],
        },
      },
      {
        provide: REPOSITORIO_QUALIFICACOES,
        useValue: {
          buscarTipoItem: async () => "equipamento",
          incluir: async () => true,
          remover: async () => true,
          listar: async () => ["OPERAR-BETONEIRA"],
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

    const resultado = await controller.cadastrar(corpoValido, usuarioGestor);

    expect(resultado).toEqual({
      tipo: "Cadastrado",
      id: "item-1",
    });
  });

  it("rejeita identificacao duplicada com 409", async () => {
    const controller = await criarController();

    await controller.cadastrar(corpoValido, usuarioGestor);

    await expect(controller.cadastrar(corpoValido, usuarioGestor)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it("rejeita dados invalidos com 400", async () => {
    const controller = await criarController();

    await expect(
      controller.cadastrar(
        {
          ...corpoValido,
          descricao: "AB",
        },
        usuarioGestor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("lista itens cadastrados", async () => {
    const controller = await criarController();

    const resultado = await controller.listar(usuarioGestor, {});

    expect(resultado).toEqual([]);
  });

  // UC-FER-01 / T-FER-1 — Rejeitar filtros inválidos.
  it("retorna 400 para filtro de tipo invalido", async () => {
    const controller = await criarController();

    await expect(controller.listar(usuarioGestor, { tipo: "veiculo" })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  // UC-FER-01 / RF-FER-01 — Alteração pela API.
  it("altera item valido", async () => {
    const controller = await criarController();

    const id = "123e4567-e89b-42d3-a456-426614174000";

    const resultado = await controller.alterar(
      id,
      {
        descricao: "Betoneira atualizada",
        categoria: "Maquinas",
        identificacao: "BET-002",
        diaria: 150.5,
        ativo: true,
      },
      usuarioGestor,
    );

    expect(resultado).toEqual({ tipo: "Alterado", id });
  });

  it("rejeita diaria imprecisa na alteracao", async () => {
    const controller = await criarController();

    await expect(
      controller.alterar(
        "123e4567-e89b-42d3-a456-426614174000",
        {
          descricao: "Betoneira atualizada",
          categoria: "Maquinas",
          identificacao: "BET-002",
          diaria: 0.001,
          ativo: true,
        },
        usuarioGestor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("nega listagem para padrao sem vinculo", async () => {
    const controller = await criarController();

    await expect(
      controller.listar(
        {
          id: "usuario-1",
          nome: "Usuario padrao",
          email: null,
          perfis: ["padrao"],
        },
        {},
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("lista qualificacoes do equipamento", async () => {
    const controller = await criarController();

    const resultado = await controller.listarQualificacoes(
      usuarioGestor,
      "123e4567-e89b-42d3-a456-426614174000",
    );

    expect(resultado).toEqual(["OPERAR-BETONEIRA"]);
  });

  it("remove qualificacao exigida", async () => {
    const controller = await criarController();

    const resultado = await controller.removerQualificacao(
      "123e4567-e89b-42d3-a456-426614174000",
      "OPERAR-BETONEIRA",
      usuarioGestor,
    );

    expect(resultado).toEqual({ tipo: "Removida" });
  });

  it("recusa inclusao sem integracao PES", async () => {
    const controller = await criarController();

    await expect(
      controller.incluirQualificacao(
        "123e4567-e89b-42d3-a456-426614174000",
        {
          qualificacaoId: "OPERAR-BETONEIRA",
        },
        usuarioGestor,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

const usuarioGestor: UsuarioAutenticado = {
  id: "gestor-1",
  nome: "Gestor",
  email: null,
  perfis: ["gestor"],
};
