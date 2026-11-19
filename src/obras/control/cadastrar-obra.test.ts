import { describe, expect, it } from "@jest/globals";
import type { DadosObra, Obra } from "../entity/esquema-obra.ts";
import { cadastrarObra } from "./cadastrar-obra.ts";
import type { RepositorioObras } from "./repositorio-obras.ts";

/** Repositório em memória: testa o control sem banco de dados. */
function repositorioEmMemoria(): RepositorioObras {
  const obras: Obra[] = [];
  return {
    existeAtivaComNome: async (nome) => obras.some((o) => o.nome === nome),
    cadastrar: async (dados: DadosObra) => {
      const codigo = `OBR-${obras.length + 1}`;
      obras.push({ ...dados, codigo });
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

describe("cadastrarObra (UC-OBR-01)", () => {
  it("cadastra e devolve o código", async () => {
    expect(await cadastrarObra(repositorioEmMemoria(), entrada)).toEqual({
      tipo: "Cadastrada",
      codigo: "OBR-1",
    });
  });

  it("A1: devolve os erros por campo", async () => {
    const r = await cadastrarObra(repositorioEmMemoria(), { ...entrada, nome: "" });
    expect(r.tipo).toBe("CamposInvalidos");
  });

  it("A2: recusa nome já em uso", async () => {
    const repo = repositorioEmMemoria();
    await cadastrarObra(repo, entrada);
    expect((await cadastrarObra(repo, entrada)).tipo).toBe("NomeEmUso");
  });
});
