import { describe, expect, it } from "@jest/globals";
import { repositorioObrasEmMemoria } from "../../control/repositorio-obras-em-memoria.ts";
import { ConflictException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { UsuarioAutenticado } from "../../../compartilhado/usuario.ts";
import { REPOSITORIO_OBRAS } from "../../control/repositorio-obras.ts";
import { ObrasController } from "./obras.controller.ts";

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
      providers: [{ provide: REPOSITORIO_OBRAS, useValue: repositorioObrasEmMemoria() }],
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
