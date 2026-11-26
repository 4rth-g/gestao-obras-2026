/**
 * @jest-environment jsdom
 */
import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthContext, type AuthContextProps } from "react-oidc-context";
import { MemoryRouter } from "react-router";
import { PaginaObras } from "./PaginaObras.tsx";

/** Login simulado: só o que a tela lê do token (id, nome e perfis em realm_access.roles). */
function autenticacao(perfis: string[]) {
  const carga = btoa(JSON.stringify({ realm_access: { roles: perfis } }));
  return {
    user: {
      profile: { sub: "id-do-gestor", name: "Gabriel Gestor" },
      access_token: `cabecalho.${carga}.assinatura`,
    },
  } as unknown as AuthContextProps;
}

function renderizar(perfis: string[] = ["gestor"]) {
  render(
    <AuthContext.Provider value={autenticacao(perfis)}>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PaginaObras />
        </MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
}

describe("PaginaObras", () => {
  it("lista as obras vindas da API, com situação e gestor responsável (RF-OBR-13)", async () => {
    const obras = [
      {
        codigo: "OBR-00001",
        nome: "Residencial Jardim Rosa",
        tipo: "residencial",
        cidade: "Aracaju",
        uf: "SE",
        inicioPrevisto: "2027-01-10",
        terminoPrevisto: "2027-12-20",
        situacao: "Em planejamento",
        gestorId: "id-do-gestor",
      },
      {
        codigo: "OBR-00002",
        nome: "Galpão Industrial",
        tipo: "industrial",
        cidade: "Itabaiana",
        uf: "SE",
        inicioPrevisto: "2027-02-01",
        terminoPrevisto: "2027-11-30",
        situacao: "Em execução",
        gestorId: "id-de-outro-gestor",
      },
      {
        codigo: "OBR-00003",
        nome: "Obra antiga",
        tipo: "reforma",
        cidade: "Aracaju",
        uf: "SE",
        inicioPrevisto: "2026-01-01",
        terminoPrevisto: "2026-06-30",
        situacao: "Concluída",
        gestorId: null,
      },
    ];
    globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => obras })) as never;

    renderizar();

    const tabela = await screen.findByRole("table", { name: "Obras cadastradas" });
    const cabecalhos = within(tabela)
      .getAllByRole("columnheader")
      .map((celula) => celula.textContent);
    expect(cabecalhos).toEqual(["Código", "Nome", "Cidade", "Situação", "Gestor responsável"]);

    // Cada linha: código, nome, cidade/UF, situação e gestor (nome, id ou "—").
    const linhas = within(tabela).getAllByRole("row").slice(1); // a primeira é o cabeçalho
    const celulas = linhas.map((linha) =>
      within(linha)
        .getAllByRole("cell")
        .map((celula) => celula.textContent),
    );
    expect(celulas).toEqual([
      ["OBR-00001", "Residencial Jardim Rosa", "Aracaju/SE", "Em planejamento", "Gabriel Gestor"],
      ["OBR-00002", "Galpão Industrial", "Itabaiana/SE", "Em execução", "id-de-outro-gestor"],
      ["OBR-00003", "Obra antiga", "Aracaju/SE", "Concluída", "—"],
    ]);
  });

  it.each([
    ["gestor", true],
    ["administrador", true],
    ["padrao", false],
  ])("formulário de cadastro para o perfil %s: %s (UC-OBR-01)", async (perfil, visivel) => {
    globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => [] })) as never;
    renderizar([perfil]);
    await screen.findByRole("table", { name: "Obras cadastradas" });
    expect(screen.queryByRole("button", { name: "Cadastrar" }) !== null).toBe(visivel);
  });
});
