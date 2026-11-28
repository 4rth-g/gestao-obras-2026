import { it, expect, jest } from "@jest/globals";
import { manterCadastro, consultarCadastros, type RepositorioPessoas } from "./manter-cadastros.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { Catalogo } from "../entity/cadastros.ts";
const id = crypto.randomUUID(),
  funcaoId = crypto.randomUUID();
const gestor: UsuarioAutenticado = { id, nome: "Gestor", email: null, perfis: ["gestor"] };
const dados = {
  nome: "Maria Silva",
  cpf: "52998224725",
  funcaoId,
  diariaCentavos: 12550,
  ativo: true,
  qualificacoes: [],
};
function ambiente() {
  const c: Catalogo = {
    pessoas: [],
    equipes: [],
    funcoes: [{ id: funcaoId, nome: "Pedreiro", ativo: true, versao: 1 }],
  };
  const repo: RepositorioPessoas = {
    transacionar: async (f) => f(),
    listar: async () => c,
    salvarPessoa: jest.fn<RepositorioPessoas["salvarPessoa"]>().mockResolvedValue(id),
    salvarEquipe: jest.fn<RepositorioPessoas["salvarEquipe"]>().mockResolvedValue(id),
    salvarFuncao: jest.fn<RepositorioPessoas["salvarFuncao"]>().mockResolvedValue(id),
  };
  return { c, repo };
}
it("autoriza Gestor e Administrador no cadastro global", async () => {
  for (const perfis of [["gestor"], ["administrador"]] as const) {
    const { repo } = ambiente();
    expect(await manterCadastro(repo, { ...gestor, perfis }, { tipo: "pessoa", dados })).toEqual({
      tipo: "Salvo",
      id,
    });
  }
});
it("nega leitura e escrita a Padrão e identidade ausente sem consultar repositório", async () => {
  const { repo } = ambiente();
  repo.listar = jest.fn<RepositorioPessoas["listar"]>();
  for (const u of [undefined, { ...gestor, perfis: ["padrao"] as const }]) {
    expect(await consultarCadastros(repo, u)).toEqual({ tipo: "AcessoNegado" });
    expect(await manterCadastro(repo, u, { tipo: "pessoa", dados })).toEqual({
      tipo: "AcessoNegado",
    });
  }
  expect(repo.listar).not.toHaveBeenCalled();
});
it("recusa CPF duplicado inclusive de Pessoa inativa", async () => {
  const { repo, c } = ambiente();
  c.pessoas.push({ ...dados, id: crypto.randomUUID(), versao: 1, ativo: false });
  expect(await manterCadastro(repo, gestor, { tipo: "pessoa", dados })).toEqual({
    tipo: "CpfDuplicado",
  });
  expect(repo.salvarPessoa).not.toHaveBeenCalled();
});
it("Pessoa é ativa no cadastro e exige função do catálogo", async () => {
  const { repo } = ambiente();
  expect(
    await manterCadastro(repo, gestor, { tipo: "pessoa", dados: { ...dados, ativo: false } }),
  ).toEqual({ tipo: "CamposInvalidos" });
  expect(
    await manterCadastro(repo, gestor, {
      tipo: "pessoa",
      dados: { ...dados, funcaoId: crypto.randomUUID() },
    }),
  ).toEqual({ tipo: "FuncaoInvalida" });
});
it("função inativa não recebe novos cadastros, mas preserva cadastro existente", async () => {
  const { repo, c } = ambiente();
  c.funcoes[0]!.ativo = false;
  expect(await manterCadastro(repo, gestor, { tipo: "pessoa", dados })).toEqual({
    tipo: "FuncaoInvalida",
  });
  c.pessoas.push({ ...dados, id, versao: 1 });
  expect(
    await manterCadastro(repo, gestor, {
      tipo: "pessoa",
      id,
      versao: 1,
      dados: { ...dados, ativo: false },
    }),
  ).toEqual({ tipo: "Salvo", id });
});
it("formulário obsoleto não grava e versão precisa ser informada", async () => {
  const { repo, c } = ambiente();
  c.pessoas.push({ ...dados, id, versao: 2 });
  expect(await manterCadastro(repo, gestor, { tipo: "pessoa", id, versao: 1, dados })).toEqual({
    tipo: "Conflito",
  });
  expect(await manterCadastro(repo, gestor, { tipo: "pessoa", id, dados })).toEqual({
    tipo: "CamposInvalidos",
  });
  expect(repo.salvarPessoa).not.toHaveBeenCalled();
});
it("rejeita Equipe com membro inexistente ou líder fora da Equipe", async () => {
  const { repo } = ambiente();
  expect(
    await manterCadastro(repo, gestor, {
      tipo: "equipe",
      dados: { nome: "Equipe Alfa", liderId: id, membros: [id], ativo: true },
    }),
  ).toEqual({ tipo: "MembroInvalido" });
  expect(
    await manterCadastro(repo, gestor, {
      tipo: "equipe",
      dados: { nome: "Equipe Alfa", liderId: crypto.randomUUID(), membros: [id], ativo: true },
    }),
  ).toEqual({ tipo: "CamposInvalidos" });
  expect(repo.salvarEquipe).not.toHaveBeenCalled();
});
it("retorna falha se a transação de persistência abortar", async () => {
  const { repo } = ambiente();
  repo.salvarPessoa = async () => {
    throw new Error("Falha na identidade");
  };
  expect(await manterCadastro(repo, gestor, { tipo: "pessoa", dados })).toEqual({
    tipo: "FalhaAoGravar",
  });
});
