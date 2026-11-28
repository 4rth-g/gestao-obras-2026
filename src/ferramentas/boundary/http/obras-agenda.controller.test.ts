import { expect, test } from "@jest/globals";
import { ObrasAgendaController } from "./obras-agenda.controller.ts";
import type {
  ConsultaObrasPlanejamento,
  ContextoObraPlanejamento,
} from "../../control/contratos-agenda.ts";

test("Gestor global consulta obras para bloquear sem vínculo; Cliente e conta inativa não acessam agenda", async () => {
  let c: ContextoObraPlanejamento = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2027-01-01",
    situacao: "Em execução",
    papeis: [],
    usuario: { id: "gestor", ativo: true, administrador: false, gestor: true },
  };
  const fonte: ConsultaObrasPlanejamento = {
    consultarContexto: async () => undefined,
    listarContextos: async () => [],
    listarContextosCompras: async () => [c],
  };
  const controller = new ObrasAgendaController(fonte);
  const u = { id: "gestor", nome: "Gestor", email: null, perfis: ["gestor" as const] };
  expect(await controller.listar(u)).toEqual([{ codigo: "OBRA", nome: "Obra" }]);
  c = { ...c, usuario: { ...c.usuario, ativo: false } };
  expect(await controller.listar(u)).toEqual([]);
  c = { ...c, usuario: { ...c.usuario, ativo: true, gestor: false } };
  const cliente = { ...c, papeis: ["Cliente" as const] };
  fonte.listarContextosCompras = async () => [cliente];
  expect(await controller.listar(u)).toEqual([]);
});
