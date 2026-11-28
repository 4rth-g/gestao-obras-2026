import { expect, test } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, PapelObra } from "../../obras/api.ts";
import { podeListarItens } from "./autorizar-listagem-itens.ts";

const padrao: UsuarioAutenticado = {
  id: "usuario-1",
  nome: "Integrante",
  email: null,
  perfis: ["padrao"],
};

function obrasCom(papeis: readonly PapelObra[]): ConsultaObrasPlanejamento {
  return {
    consultarContexto: async () => undefined,

    listarContextos: async (usuario) =>
      papeis.length === 0
        ? []
        : [
            {
              codigo: "OBR-00001",
              nome: "Obra de teste",
              inicioPrevisto: "2026-01-01",
              terminoPrevisto: "2026-12-31",
              situacao: "Em execução" as const,
              usuario: {
                id: usuario.id,
                ativo: true,
                administrador: false,
                gestor: false,
              },
              papeis,
            },
          ],
  };
}

// UC-FER-01 / T-FER-1 — Regras de acesso da Tabela 99.
test("permite administrador sem vinculo", async () => {
  const usuario = {
    ...padrao,
    perfis: ["administrador"] as const,
  };

  expect(await podeListarItens(usuario, obrasCom([]))).toBe(true);
});

test("permite gestor global sem vinculo", async () => {
  const usuario = {
    ...padrao,
    perfis: ["gestor"] as const,
  };

  expect(await podeListarItens(usuario, obrasCom([]))).toBe(true);
});

test("nega padrao sem vinculo", async () => {
  expect(await podeListarItens(padrao, obrasCom([]))).toBe(false);
});

test("nega cliente exclusivo", async () => {
  expect(await podeListarItens(padrao, obrasCom(["Cliente"]))).toBe(false);
});

test("nega quando Obras nao retorna vinculo revogado", async () => {
  // O contrato de Obras exclui vinculos com revogadoEm preenchido.
  expect(await podeListarItens(padrao, obrasCom([]))).toBe(false);
});

test("permite integrante da equipe", async () => {
  expect(await podeListarItens(padrao, obrasCom(["Integrante da equipe"]))).toBe(true);
});

test("permite gestor da obra", async () => {
  expect(await podeListarItens(padrao, obrasCom(["Gestor da obra"]))).toBe(true);
});
