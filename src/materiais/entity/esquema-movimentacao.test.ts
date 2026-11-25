import { describe, expect, it } from "@jest/globals";
import {
  calcularSaldoDisponivel,
  esquemaRegistrarEntrada,
  esquemaRegistrarTransferencia,
} from "./esquema-movimentacao.ts";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_MAT = "33333333-3333-4333-8333-333333333333";

describe("esquema-movimentacao", () => {
  it("valida entrada de material com dados corretos", () => {
    const res = esquemaRegistrarEntrada.safeParse({
      obraCodigo: "OBR-0001",
      depositoId: UUID_1,
      materialId: UUID_MAT,
      quantidade: 25.5,
    });
    expect(res.success).toBe(true);
  });

  it("rejeita entrada com quantidade zero ou negativa", () => {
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

  it("aceita transferência entre depósitos distintos da obra", () => {
    const res = esquemaRegistrarTransferencia.safeParse({
      obraCodigo: "OBR-0001",
      depositoOrigemId: UUID_1,
      depositoDestinoId: UUID_2,
      materialId: UUID_MAT,
      quantidade: 10,
    });
    expect(res.success).toBe(true);
  });

  it("calcula corretamente o saldo disponível descontando reservas ativas", () => {
    expect(calcularSaldoDisponivel(100, 35.5)).toBe(64.5);
  });
});
