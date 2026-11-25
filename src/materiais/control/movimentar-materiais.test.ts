import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "../../obras/api.ts";
import {
  confirmarRecebimentoTransferencia,
  registrarEntradaMaterial,
  registrarTransferenciaMaterial,
} from "./movimentar-materiais.ts";
import type { RepositorioMateriais } from "./repositorio-materiais.ts";

const DEP_1 = "11111111-1111-4111-8111-111111111111";
const DEP_2 = "22222222-2222-4222-8222-222222222222";
const MAT_1 = "33333333-3333-4333-8333-333333333333";
const MOV_1 = "44444444-4444-4444-8444-444444444444";

const usuarioAlmoxarife: UsuarioAutenticado = {
  id: "user-1",
  nome: "Almoxarife",
  email: "almox@obra.com",
  perfis: ["padrao"],
};

function criarContextoObra(
  situacao: ContextoObraPlanejamento["situacao"] = "Em execução",
  papeis: ContextoObraPlanejamento["papeis"] = ["Integrante da equipe"],
): ConsultaObrasPlanejamento {
  return {
    async consultarContexto() {
      return {
        codigo: "OBR-0001",
        nome: "Obra Teste",
        inicioPrevisto: "2026-01-01",
        terminoPrevisto: "2026-12-31",
        situacao,
        usuario: { id: "user-1", ativo: true, administrador: false, gestor: false },
        papeis,
      };
    },
    async listarContextos() {
      return [];
    },
  };
}

function criarRepoFake(saldoInicial = 50): RepositorioMateriais & {
  saldoOrigem: number;
  saldoDestino: number;
  confirmada: boolean;
} {
  const estado = {
    saldoOrigem: saldoInicial,
    saldoDestino: 0,
    confirmada: false,
    async transacionar<T>(op: () => Promise<T>) {
      return op();
    },
    async listarMateriaisAtivos() {
      return [];
    },
    async listarDepositosDaObra() {
      return [];
    },
    async listarTransferenciasPendentes() {
      return [];
    },
    async buscarMaterialPorId() {
      return {
        id: MAT_1,
        codigoInterno: "MAT-001",
        descricaoPadronizada: "Cimento CP-II 50kg",
        unidadeEstoque: "SC",
        situacao: "Ativa",
      };
    },
    async buscarDepositoPorId(id: string) {
      if (id === DEP_1) return { id: DEP_1, obraCodigo: "OBR-0001", nome: "Central", ativo: true };
      if (id === DEP_2) return { id: DEP_2, obraCodigo: "OBR-0001", nome: "Bloco B", ativo: true };
      return undefined;
    },
    async consultarSaldoDisponivel() {
      return estado.saldoOrigem;
    },
    async gravarEntrada(dados: { quantidade: number }) {
      estado.saldoOrigem += dados.quantidade;
      return { id: MOV_1 };
    },
    async gravarTransferenciaEnvio(dados: { quantidade: number }) {
      estado.saldoOrigem -= dados.quantidade;
      return { id: MOV_1 };
    },
    async confirmarRecebimentoTransferencia() {
      if (estado.confirmada) return { erro: "JaConfirmada" as const };
      estado.confirmada = true;
      estado.saldoDestino += 20;
      return { ok: true as const };
    },
  };
  return estado;
}

describe("UC-MAT-01: Registrar entrada e transferência", () => {
  it("registra entrada de material e incrementa saldo", async () => {
    const repo = criarRepoFake(10);
    const res = await registrarEntradaMaterial(repo, criarContextoObra(), usuarioAlmoxarife, {
      obraCodigo: "OBR-0001",
      depositoId: DEP_1,
      materialId: MAT_1,
      quantidade: 30,
    });
    expect(res).toEqual({ tipo: "Registrada", id: MOV_1 });
    expect(repo.saldoOrigem).toBe(40);
  });

  it("bloqueia entrada se a obra estiver Concluída", async () => {
    const repo = criarRepoFake(10);
    const res = await registrarEntradaMaterial(
      repo,
      criarContextoObra("Concluída"),
      usuarioAlmoxarife,
      { obraCodigo: "OBR-0001", depositoId: DEP_1, materialId: MAT_1, quantidade: 30 },
    );
    expect(res).toEqual({ tipo: "ObraEncerrada", situacao: "Concluída" });
  });

  it("rejeita transferência com saldo disponível insuficiente", async () => {
    const repo = criarRepoFake(15);
    const res = await registrarTransferenciaMaterial(repo, criarContextoObra(), usuarioAlmoxarife, {
      obraCodigo: "OBR-0001",
      depositoOrigemId: DEP_1,
      depositoDestinoId: DEP_2,
      materialId: MAT_1,
      quantidade: 20,
    });
    expect(res.tipo).toBe("RegraNegocio");
  });

  it("efetiva transferência no destino somente após confirmação de recebimento (RF-MAT-08)", async () => {
    const repo = criarRepoFake(50);

    // 1. Envio deduz da origem, mas destino continua 0
    const envio = await registrarTransferenciaMaterial(
      repo,
      criarContextoObra(),
      usuarioAlmoxarife,
      {
        obraCodigo: "OBR-0001",
        depositoOrigemId: DEP_1,
        depositoDestinoId: DEP_2,
        materialId: MAT_1,
        quantidade: 20,
      },
    );
    expect(envio).toEqual({ tipo: "Registrada", id: MOV_1 });
    expect(repo.saldoOrigem).toBe(30);
    expect(repo.saldoDestino).toBe(0);

    // 2. Confirmação efetiva a entrada no destino
    const conf = await confirmarRecebimentoTransferencia(
      repo,
      criarContextoObra(),
      usuarioAlmoxarife,
      "OBR-0001",
      { movimentacaoId: MOV_1 },
    );
    expect(conf).toEqual({ tipo: "Confirmada", id: MOV_1 });
    expect(repo.saldoDestino).toBe(20);
  });
});
