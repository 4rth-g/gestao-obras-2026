import { describe, expect, it } from "@jest/globals";
import { DIRETORIO_USUARIOS } from "../../control/diretorio-usuarios.ts";
import {
  diretorioEmMemoria,
  repositorioObrasEmMemoria,
} from "../../control/repositorio-obras-em-memoria.ts";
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
  logradouro: "Rua A",
  numero: "10",
  bairro: "Centro",
  cep: "49000000",
  proprietarioId: "00000000-0000-4000-8000-000000000001",
};

/** Repositório em memória com o proprietário 00000000-0000-4000-8000-000000000001 já cadastrado. */
function repositorioComProprietario() {
  const repositorio = repositorioObrasEmMemoria();
  void repositorio.cadastrarProprietario({
    tipoPessoa: "Física",
    nome: "Maria Dona",
    documento: "52998224725",
  });
  return repositorio;
}

describe("ObrasController", () => {
  it("cadastra, lista e recusa nome repetido com 409", async () => {
    // O módulo de teste troca o repositório Prisma por um em memória: sem banco.
    const modulo = await Test.createTestingModule({
      controllers: [ObrasController],
      providers: [
        { provide: REPOSITORIO_OBRAS, useValue: repositorioComProprietario() },
        {
          provide: DIRETORIO_USUARIOS,
          useValue: diretorioEmMemoria([
            { id: "USR-1", nome: "Gestor Teste", ativo: true, perfis: ["gestor"] },
          ]),
        },
      ],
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

  it("recusa com 409 a alteração de situação com versão antiga (RF-OBR-20, E1)", async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ObrasController],
      providers: [
        { provide: REPOSITORIO_OBRAS, useValue: repositorioComProprietario() },
        {
          provide: DIRETORIO_USUARIOS,
          useValue: diretorioEmMemoria([
            { id: "USR-1", nome: "Gestor Teste", ativo: true, perfis: ["gestor"] },
          ]),
        },
      ],
    }).compile();
    const controller = modulo.get(ObrasController);
    await controller.cadastrar(corpo, usuarioTeste);
    const cancelar = { destino: "Cancelada", justificativa: "Falta de verba do dono", versao: 0 };

    await controller.alterarSituacao("OBR-1", cancelar, usuarioTeste); // versão 0 → 1
    await expect(
      controller.alterarSituacao("OBR-1", cancelar, usuarioTeste),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
