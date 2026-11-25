import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { DadosObra, ResumoObra } from "../entity/esquema-obra.ts";
import { cadastrarObra } from "./cadastrar-obra.ts";
import type { RepositorioObras } from "./repositorio-obras.ts";

/** Repositório em memória: testa o control sem banco de dados. */
function repositorioEmMemoria(): RepositorioObras {
  const obras: ResumoObra[] = [];
  return {
    existeAtivaComNome: async (nome) => obras.some((obra) => obra.nome === nome),
    cadastrar: async (dados: DadosObra, gestorId: string) => {
      const codigo = `OBR-${obras.length + 1}`;
      obras.push({ ...dados, codigo, situacao: "Em planejamento", gestorId });
      return codigo;
    },
    listar: async () => obras,
  };
}

const entrada = {
  nome: "Residencial Jardim Rosa",
  tipo: "residencial",
  cidade: "Aracaju",
  uf: "SE",
  inicioPrevisto: "2027-01-10",
  terminoPrevisto: "2027-12-20",
};

const usuarioTeste: UsuarioAutenticado = {
  id: "USR-1",
  nome: "Gestor Teste",
  email: "gestor.teste@example.com",
  perfis: ["gestor"],
};

describe("cadastrarObra (UC-OBR-01)", () => {
  it("cadastra e devolve o código", async () => {
    expect(await cadastrarObra(repositorioEmMemoria(), usuarioTeste, entrada)).toEqual({
      tipo: "Cadastrada",
      codigo: "OBR-1",
    });
  });

  it("A1: devolve os erros por campo", async () => {
    const resultado = await cadastrarObra(repositorioEmMemoria(), usuarioTeste, {
      ...entrada,
      nome: "",
    });
    expect(resultado.tipo).toBe("CamposInvalidos");
  });

  it("A2: recusa nome já em uso", async () => {
    const repo = repositorioEmMemoria();
    await cadastrarObra(repo, usuarioTeste, entrada);
    expect((await cadastrarObra(repo, usuarioTeste, entrada)).tipo).toBe("NomeEmUso");
  });

  it("E1: falha ao gravar devolve FalhaAoGravar", async () => {
    const repo = repositorioEmMemoria();
    repo.cadastrar = async () => {
      throw new Error("banco indisponível");
    };
    expect((await cadastrarObra(repo, usuarioTeste, entrada)).tipo).toBe("FalhaAoGravar");
  });

  it("RF-OBR-06: quem cadastra é passado como Gestor da obra", async () => {
    const repo = repositorioEmMemoria();
    let gestorRecebido: string | undefined;
    repo.cadastrar = async (_dados, gestorId) => {
      gestorRecebido = gestorId;
      return "OBR-1";
    };
    await cadastrarObra(repo, usuarioTeste, entrada);
    expect(gestorRecebido).toBe(usuarioTeste.id);
  });
});
