import { describe, expect, it } from "@jest/globals";
import { ConflictException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { REPOSITORIO_OBRAS, type RepositorioObras } from "../../control/repositorio-obras.ts";
import type { DadosObra, ResumoObra } from "../../entity/esquema-obra.ts";
import { ObrasController } from "./obras.controller.ts";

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

const usuarioTeste: UsuarioAutenticado = {
  id: "USR-1",
  nome: "Gestor Teste",
  email: "gestor.teste@example.com",
  perfis: ["gestor"],
};

const corpo = {
  nome: "Residencial Jardim Rosa",
  tipo: "residencial",
  cidade: "Aracaju",
  uf: "SE",
  inicioPrevisto: "2027-01-10",
  terminoPrevisto: "2027-12-20",
};

describe("ObrasController", () => {
  it("cadastra, lista e recusa nome repetido com 409", async () => {
    // O módulo de teste troca o repositório Prisma por um em memória: sem banco.
    const modulo = await Test.createTestingModule({
      controllers: [ObrasController],
      providers: [{ provide: REPOSITORIO_OBRAS, useValue: repositorioEmMemoria() }],
    }).compile();
    const controller = modulo.get(ObrasController);

    expect(await controller.cadastrar(corpo, usuarioTeste)).toEqual({
      tipo: "Cadastrada",
      codigo: "OBR-1",
    });
    expect(await controller.listar(usuarioTeste)).toHaveLength(1);
    await expect(controller.cadastrar(corpo, usuarioTeste)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
