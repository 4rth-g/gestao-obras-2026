import { describe, expect, it } from "@jest/globals";
import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { EtapasController } from "./etapas.controller.ts";
import type {
  RepositorioEtapas,
  ConsultaObrasPlanejamento,
} from "../../control/repositorio-etapas.ts";

const repositorio: RepositorioEtapas = {
  transacionar: async () => {
    throw new Error("Não deve acessar o banco");
  },
};
const obras: ConsultaObrasPlanejamento = {
  consultarContexto: async () => undefined,
  listarContextos: async () => [],
};
describe("EtapasController", () => {
  it("traduz identidade vazia em HTTP 401 sem consultar o banco", async () => {
    const controller = new EtapasController(repositorio, obras);
    await expect(
      controller.listar({ id: "", nome: "", email: null, perfis: [] }, "OBR-00001"),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it("traduz campos inválidos em HTTP 400", async () => {
    const controller = new EtapasController(repositorio, obras);
    await expect(
      controller.cadastrar(
        { id: "gestor", nome: "Gestor", email: null, perfis: ["gestor"] },
        "OBR-00001",
        {},
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
