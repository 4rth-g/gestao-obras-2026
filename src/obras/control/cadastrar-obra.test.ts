import { describe, expect, it } from "@jest/globals";
import { repositorioObrasEmMemoria } from "./repositorio-obras-em-memoria.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { cadastrarObra } from "./cadastrar-obra.ts";

const entrada = {
  nome: "Residencial Jardim Rosa",
  tipo: "residencial",
  cidade: "Aracaju",
  uf: "SE",
  inicioPrevisto: "2027-01-10",
  terminoPrevisto: "2027-12-20",
  logradouro: "Rua das Flores",
  numero: "S/N",
  bairro: "Centro",
  cep: "49000-000", // com máscara: gravado só com dígitos
  proprietarioId: "00000000-0000-4000-8000-000000000001",
};

/** Repositório com o proprietário 00000000-0000-4000-8000-000000000001 já cadastrado. */
async function repositorioComProprietario() {
  const repositorio = repositorioObrasEmMemoria();
  await repositorio.cadastrarProprietario({
    tipoPessoa: "Física",
    nome: "Maria Dona",
    documento: "52998224725",
  });
  return repositorio;
}

const usuarioTeste: UsuarioAutenticado = {
  id: "USR-1",
  nome: "Gestor Teste",
  email: "gestor.teste@example.com",
  perfis: ["gestor"],
};

describe("cadastrarObra (UC-OBR-01)", () => {
  it("cadastra e devolve o código", async () => {
    expect(await cadastrarObra(await repositorioComProprietario(), usuarioTeste, entrada)).toEqual({
      tipo: "Cadastrada",
      codigo: "OBR-1",
    });
  });

  it("A1: devolve os erros por campo", async () => {
    const resultado = await cadastrarObra(await repositorioComProprietario(), usuarioTeste, {
      ...entrada,
      nome: "",
    });
    expect(resultado.tipo).toBe("CamposInvalidos");
  });

  it("A2: recusa nome já em uso", async () => {
    const repo = await repositorioComProprietario();
    await cadastrarObra(repo, usuarioTeste, entrada);
    expect((await cadastrarObra(repo, usuarioTeste, entrada)).tipo).toBe("NomeEmUso");
  });

  it("E1: falha ao gravar devolve FalhaAoGravar", async () => {
    const repo = await repositorioComProprietario();
    repo.cadastrar = async () => {
      throw new Error("banco indisponível");
    };
    expect((await cadastrarObra(repo, usuarioTeste, entrada)).tipo).toBe("FalhaAoGravar");
  });

  it("RF-OBR-06: quem cadastra é passado como Gestor da obra", async () => {
    const repo = await repositorioComProprietario();
    let gestorRecebido: string | undefined;
    repo.cadastrar = async (_dados, gestorId) => {
      gestorRecebido = gestorId;
      return "OBR-1";
    };
    await cadastrarObra(repo, usuarioTeste, entrada);
    expect(gestorRecebido).toBe(usuarioTeste.id);
  });

  it("RF-OBR-01: exige endereço e proprietário", async () => {
    const semEndereco = { ...entrada, logradouro: "", cep: "4900" };
    const resultado = await cadastrarObra(
      await repositorioComProprietario(),
      usuarioTeste,
      semEndereco,
    );
    expect(resultado).toMatchObject({
      tipo: "CamposInvalidos",
      erros: { logradouro: expect.any(String), cep: "CEP com 8 dígitos" },
    });
  });

  it("RF-OBR-07: recusa proprietário que não está cadastrado", async () => {
    const resultado = await cadastrarObra(await repositorioComProprietario(), usuarioTeste, {
      ...entrada,
      proprietarioId: "00000000-0000-4000-8000-000000000009",
    });
    expect(resultado).toEqual({
      tipo: "CamposInvalidos",
      erros: { proprietarioId: "Proprietário não encontrado" },
    });
  });
});
