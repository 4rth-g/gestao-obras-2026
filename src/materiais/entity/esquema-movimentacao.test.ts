import { describe, expect, it } from "@jest/globals";
import {
  calcularSaldoDisponivel,
  esquemaRegistrarEntrada,
  esquemaRegistrarTransferencia,
} from "./esquema-movimentacao.ts";
import { Transferencia } from "./transferencia.ts";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_MAT = "33333333-3333-4333-8333-333333333333";

describe("esquema-movimentacao e entidade Transferencia", () => {
  it("valida entrada com até 4 casas decimais", () => {
    const res = esquemaRegistrarEntrada.safeParse({
      obraCodigo: "OBR-0001",
      depositoId: UUID_1,
      materialId: UUID_MAT,
      quantidade: 25.1255,
    });
    expect(res.success).toBe(true);
  });

  it("rejeita quantidade com mais de 4 casas decimais (ex.: 0,00005)", () => {
    const res = esquemaRegistrarTransferencia.safeParse({
      obraCodigo: "OBR-0001",
      depositoOrigemId: UUID_1,
      depositoDestinoId: UUID_2,
      materialId: UUID_MAT,
      quantidade: 0.00005,
    });
    expect(res.success).toBe(false);
  });

  it("rejeita quantidade zero ou negativa", () => {
    const res = esquemaRegistrarEntrada.safeParse({
      obraCodigo: "OBR-0001",
      depositoId: UUID_1,
      materialId: UUID_MAT,
      quantidade: 0,
    });
    expect(res.success).toBe(false);
  });

  it("rejeita transferência entre o mesmo depósito", () => {
    const res = esquemaRegistrarTransferencia.safeParse({
      obraCodigo: "OBR-0001",
      depositoOrigemId: UUID_1,
      depositoDestinoId: UUID_1,
      materialId: UUID_MAT,
      quantidade: 10,
    });
    expect(res.success).toBe(false);
  });

  it("calcula corretamente o saldo disponível com precisão de 4 casas", () => {
    expect(calcularSaldoDisponivel(1.0, 0.0005)).toBe(0.9995);
  });

  it("Transferencia.confirmarRecebimento bloqueia outra Obra e dupla confirmação", () => {
    const transf = new Transferencia({
      id: UUID_1,
      obraCodigo: "OBR-0002",
      materialId: UUID_MAT,
      depositoOrigemId: UUID_1,
      depositoDestinoId: UUID_2,
      quantidade: 10,
      confirmadaRecebimento: false,
      confirmadaPorId: null,
      confirmadaEm: null,
    });

    expect(transf.confirmarRecebimento("OBR-0001", "user-1")).toEqual({
      ok: false,
      erro: "OutraObra",
    });
    expect(transf.confirmarRecebimento("OBR-0002", "user-1").ok).toBe(true);
    expect(transf.confirmarRecebimento("OBR-0002", "user-1")).toEqual({
      ok: false,
      erro: "JaConfirmada",
    });
  });
});
