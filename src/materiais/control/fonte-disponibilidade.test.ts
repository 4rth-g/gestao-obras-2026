import { expect, jest, test } from "@jest/globals";
import {
  fonteDisponibilidadeMateriais,
  type ReservaDisponibilidadeMaterial,
} from "./fonte-disponibilidade.ts";
const pedido = {
  obra: "OBRA",
  atividades: [{ id: "atividade", inicioPlanejado: "2027-01-04", terminoPlanejado: "2027-01-08" }],
};
const reserva: ReservaDisponibilidadeMaterial = {
  id: "reserva",
  atividadeId: "atividade",
  depositoId: "deposito",
  depositoNome: "Central",
  depositoAtivo: true,
  materialId: "material",
  materialNome: "Cimento",
  materialAtivo: true,
  restante: "1.0000",
  validade: "2027-01-08",
  fisico: "1.0000",
  totalReservado: "1.0000",
};
const consultar = (rows: ReservaDisponibilidadeMaterial[], sinal = new AbortController().signal) =>
  fonteDisponibilidadeMateriais({ consultar: async () => rows }).consultar(pedido, sinal);
test("reserva coberta não desconta novamente a própria quantidade do disponível", async () => {
  expect(await consultar([reserva])).toEqual({ tipo: "Consultada", impedimentos: [] });
});
test("validade identifica somente o trecho descoberto, em dias civis", async () => {
  expect(await consultar([{ ...reserva, validade: "2027-01-06" }])).toMatchObject({
    impedimentos: [
      {
        inicio: "2027-01-07",
        termino: "2027-01-08",
        atividadeId: "atividade",
        recurso: { nome: "Cimento — Central" },
      },
    ],
  });
  expect(await consultar([{ ...reserva, validade: "2027-01-01" }])).toMatchObject({
    impedimentos: [{ inicio: "2027-01-04" }],
  });
});
test.each(["materialAtivo", "depositoAtivo"] as const)(
  "%s inativo informa recurso, período e origem sem escrever",
  async (campo) => {
    expect(await consultar([{ ...reserva, [campo]: false }])).toMatchObject({
      impedimentos: [{ tipo: "Indisponibilidade", inicio: "2027-01-04", termino: "2027-01-08" }],
    });
  },
);
test("saldo físico insuficiente considera todas as reservas vigentes", async () => {
  expect(
    await consultar([{ ...reserva, fisico: "1.1250", totalReservado: "1.1251" }]),
  ).toMatchObject({ impedimentos: [{ chaveOrigem: "reserva:reserva:saldo" }] });
});
test("não inventa necessidade sem reserva ou fora das atividades solicitadas", async () => {
  expect(
    await consultar([
      { ...reserva, atividadeId: "outra" },
      { ...reserva, restante: "0" },
    ]),
  ).toEqual({ tipo: "Consultada", impedimentos: [] });
  const repo = { consultar: jest.fn(async () => [reserva]) };
  expect(
    await fonteDisponibilidadeMateriais(repo).consultar(
      { ...pedido, atividades: [] },
      new AbortController().signal,
    ),
  ).toEqual({ tipo: "Consultada", impedimentos: [] });
  expect(repo.consultar).not.toHaveBeenCalled();
});
test("cancelamento antes e durante leitura rejeita a fonte", async () => {
  const c = new AbortController();
  c.abort();
  await expect(consultar([reserva], c.signal)).rejects.toThrow();
  const d = new AbortController();
  const fonte = fonteDisponibilidadeMateriais({
    consultar: async () => {
      d.abort();
      return [reserva];
    },
  });
  await expect(fonte.consultar(pedido, d.signal)).rejects.toThrow();
});
