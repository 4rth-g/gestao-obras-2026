import { describe, expect, it } from "@jest/globals";
import type { PerfilAcesso, UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { buscarProprietario, cadastrarProprietario } from "./manter-proprietarios.ts";
import { repositorioObrasEmMemoria } from "./repositorio-obras-em-memoria.ts";

const usuario = (perfil: PerfilAcesso): UsuarioAutenticado => ({
  id: "USR-1",
  nome: "Teste",
  email: null,
  perfis: [perfil],
});
const pessoaFisica = { tipoPessoa: "Física", nome: "Maria Dona", documento: "529.982.247-25" };

describe("Proprietário (UC-OBR-07)", () => {
  it("cadastra só com dígitos e encontra pelo documento completo, com ou sem máscara (RF-OBR-07, 08)", async () => {
    const repositorio = repositorioObrasEmMemoria();
    expect((await cadastrarProprietario(repositorio, usuario("gestor"), pessoaFisica)).tipo).toBe(
      "ProprietarioCadastrado",
    );
    expect(await buscarProprietario(repositorio, usuario("gestor"), "52998224725")).toMatchObject({
      nome: "Maria Dona",
      documento: "52998224725",
    });
    expect(
      await buscarProprietario(repositorio, usuario("gestor"), "529.982.247-25"),
    ).toBeDefined();
    expect(await buscarProprietario(repositorio, usuario("gestor"), "529982")).toBeUndefined(); // só completo
  });

  it("recusa documento já cadastrado (RF-OBR-08)", async () => {
    const repositorio = repositorioObrasEmMemoria();
    await cadastrarProprietario(repositorio, usuario("gestor"), pessoaFisica);
    const outro = { ...pessoaFisica, nome: "Outra Pessoa" };
    expect((await cadastrarProprietario(repositorio, usuario("gestor"), outro)).tipo).toBe(
      "DocumentoEmUso",
    );
  });

  it.each([
    ["CPF inválido", { ...pessoaFisica, documento: "529.982.247-24" }],
    ["CNPJ para pessoa física", { ...pessoaFisica, documento: "11.222.333/0001-81" }],
    ["CPF para pessoa jurídica", { ...pessoaFisica, tipoPessoa: "Jurídica" }],
    ["nome curto", { ...pessoaFisica, nome: "Ma" }],
  ])("recusa %s", async (_descricao, entrada) => {
    const resultado = await cadastrarProprietario(
      repositorioObrasEmMemoria(),
      usuario("gestor"),
      entrada,
    );
    expect(resultado.tipo).toBe("CamposInvalidos");
  });

  it("exige perfil Gestor ou Administrador", async () => {
    const repositorio = repositorioObrasEmMemoria();
    expect((await cadastrarProprietario(repositorio, usuario("padrao"), pessoaFisica)).tipo).toBe(
      "SemPermissao",
    );
    expect(await buscarProprietario(repositorio, usuario("padrao"), "52998224725")).toBeUndefined();
  });
});
