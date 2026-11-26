import { describe, expect, it } from "@jest/globals";
import type { PerfilAcesso, UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { buscarProfissionais, cadastrarProfissional } from "./manter-profissionais.ts";
import { repositorioObrasEmMemoria } from "./repositorio-obras-em-memoria.ts";

const usuario = (perfil: PerfilAcesso): UsuarioAutenticado => ({
  id: "USR-1",
  nome: "Teste",
  email: null,
  perfis: [perfil],
});
const tecnico = { nome: "Paulo Lima", conselho: "CREA", uf: "SE", registro: "123456" };

describe("Profissional técnico (UC-OBR-07)", () => {
  it("cadastra e encontra pelo nome (RF-OBR-09, RF-OBR-10)", async () => {
    const repositorio = repositorioObrasEmMemoria();
    const resultado = await cadastrarProfissional(repositorio, usuario("gestor"), tecnico);
    expect(resultado.tipo).toBe("ProfissionalCadastrado");
    expect(await buscarProfissionais(repositorio, usuario("gestor"), "Paulo")).toMatchObject([
      { nome: "Paulo Lima", conselho: "CREA", uf: "SE", registro: "123456" },
    ]);
  });

  it("recusa conselho, UF e registro já cadastrados (RF-OBR-10)", async () => {
    const repositorio = repositorioObrasEmMemoria();
    await cadastrarProfissional(repositorio, usuario("gestor"), tecnico);
    const repetido = { ...tecnico, nome: "Outro Nome" };
    expect((await cadastrarProfissional(repositorio, usuario("gestor"), repetido)).tipo).toBe(
      "RegistroEmUso",
    );
  });

  it.each([
    ["nome curto", { ...tecnico, nome: "Pa" }],
    ["conselho inválido", { ...tecnico, conselho: "CRM" }],
    ["registro vazio", { ...tecnico, registro: " " }],
  ])("recusa %s", async (_descricao, entrada) => {
    const resultado = await cadastrarProfissional(
      repositorioObrasEmMemoria(),
      usuario("gestor"),
      entrada,
    );
    expect(resultado.tipo).toBe("CamposInvalidos");
  });

  it("exige perfil Gestor ou Administrador", async () => {
    const resultado = await cadastrarProfissional(
      repositorioObrasEmMemoria(),
      usuario("padrao"),
      tecnico,
    );
    expect(resultado.tipo).toBe("SemPermissao");
  });
});
