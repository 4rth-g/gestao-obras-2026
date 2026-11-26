import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "../../obras/api.ts";
import { calcularSaldoDisponivel } from "../entity/esquema-movimentacao.ts";
import type { ConsultaPlanejamento } from "./fonte-planejamento.ts";
import type {
  EventoSaidaMaterialOrcamento,
  PublicadorSaidaOrcamento,
} from "./integracao-orcamento.ts";
import {
  confirmarRecebimentoTransferencia,
  registrarEntradaMaterial,
  registrarSaidaMaterial,
  registrarTransferenciaMaterial,
} from "./movimentar-materiais.ts";
import type { RepositorioMateriais } from "./repositorio-materiais.ts";

const DEP_1 = "11111111-1111-4111-8111-111111111111";
const DEP_2 = "22222222-2222-4222-8222-222222222222";
const MAT_1 = "33333333-3333-4333-8333-333333333333";
const MOV_1 = "44444444-4444-4444-8444-444444444444";
const ATIV_1 = "55555555-5555-4555-8555-555555555555";
const RES_1 = "66666666-6666-4666-8666-666666666666";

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

function criarPlanejamentoFake(atividadeExiste = true): ConsultaPlanejamento {
  return {
    async consultarPlano() {
      return {
        tipo: "PlanoDisponibilizado",
        plano: {
          atividades: atividadeExiste ? [{ id: ATIV_1 }] : [],
        } as unknown as never,
      };
    },
    async consultarIndicadores() {
      return { tipo: "IndicadoresDisponibilizados", progressoGeral: 0, atividadesAtrasadas: 0 };
    },
  };
}

function criarRepoFake(
  saldoFisicoInicial = 100,
  reservadaInicial = 40,
): RepositorioMateriais & {
  saldoFisico: number;
  saldoDestino: number;
  reservaAtendida: number;
  confirmada: boolean;
} {
  const estado = {
    saldoFisico: saldoFisicoInicial,
    saldoDestino: 0,
    reservaAtendida: 0,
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
    async listarReservasAtivasDaObra() {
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
    async buscarReservaPorId(id: string) {
      if (id !== RES_1) return undefined;
      return {
        id: RES_1,
        obraCodigo: "OBR-0001",
        depositoId: DEP_1,
        depositoNome: "Central",
        materialId: MAT_1,
        materialDescricao: "Cimento CP-II 50kg",
        unidadeEstoque: "SC",
        atividadeId: ATIV_1,
        quantidadeReservada: reservadaInicial,
        quantidadeAtendida: estado.reservaAtendida,
        validade: "2099-12-31",
        situacao: "Ativa",
      };
    },
    async consultarSaldoDisponivel() {
      const reservadaAtiva = reservadaInicial - estado.reservaAtendida;
      return calcularSaldoDisponivel(estado.saldoFisico, reservadaAtiva);
    },
    async gravarEntrada(dados: { quantidade: number }) {
      estado.saldoFisico += dados.quantidade;
      return { id: MOV_1 };
    },
    async gravarSaida(dados: { quantidade: number; reservaId?: string }) {
      estado.saldoFisico -= dados.quantidade;
      if (dados.reservaId === RES_1) {
        estado.reservaAtendida += dados.quantidade;
      }
      return { id: MOV_1, registradaEm: "2026-11-25T12:00:00.000Z" };
    },
    async gravarTransferenciaEnvio(dados: { quantidade: number }) {
      estado.saldoFisico -= dados.quantidade;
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

describe("UC-MAT-01 e UC-MAT-02: Movimentações de materiais", () => {
  it("registra entrada de material e incrementa saldo", async () => {
    const repo = criarRepoFake(10, 0);
    const res = await registrarEntradaMaterial(repo, criarContextoObra(), usuarioAlmoxarife, {
      obraCodigo: "OBR-0001",
      depositoId: DEP_1,
      materialId: MAT_1,
      quantidade: 30,
    });
    expect(res).toEqual({ tipo: "Registrada", id: MOV_1 });
    expect(repo.saldoFisico).toBe(40);
  });

  it("rejeita saída sem reserva quando quantidade excede saldo disponível (RF-MAT-06)", async () => {
    // Saldo físico = 100, reservada = 40 -> saldo disponível = 60
    const repo = criarRepoFake(100, 40);
    const eventos: EventoSaidaMaterialOrcamento[] = [];
    const orcamento: PublicadorSaidaOrcamento = {
      async publicarSaida(ev) {
        eventos.push(ev);
      },
    };

    const res = await registrarSaidaMaterial(
      repo,
      criarContextoObra(),
      criarPlanejamentoFake(true),
      orcamento,
      usuarioAlmoxarife,
      {
        obraCodigo: "OBR-0001",
        depositoId: DEP_1,
        materialId: MAT_1,
        atividadeId: ATIV_1,
        quantidade: 61,
      },
    );

    expect(res.tipo).toBe("RegraNegocio");
    expect(eventos).toHaveLength(0);
  });

  it("registra saída com reserva deduzindo da reserva sem alterar saldo disponível e notifica Orçamento (RF-MAT-09 e RF-MAT-11)", async () => {
    // Saldo físico = 100, reservada = 40 -> saldo disponível inicial = 60
    const repo = criarRepoFake(100, 40);
    const eventos: EventoSaidaMaterialOrcamento[] = [];
    const orcamento: PublicadorSaidaOrcamento = {
      async publicarSaida(ev) {
        eventos.push(ev);
      },
    };

    const res = await registrarSaidaMaterial(
      repo,
      criarContextoObra(),
      criarPlanejamentoFake(true),
      orcamento,
      usuarioAlmoxarife,
      {
        obraCodigo: "OBR-0001",
        depositoId: DEP_1,
        materialId: MAT_1,
        atividadeId: ATIV_1,
        reservaId: RES_1,
        quantidade: 15,
      },
    );

    expect(res).toEqual({ tipo: "Registrada", id: MOV_1 });
    expect(repo.saldoFisico).toBe(85);
    expect(repo.reservaAtendida).toBe(15);
    // Saldo disponível permanece 60 (85 físico - 25 ainda reservado)
    expect(await repo.consultarSaldoDisponivel(DEP_1, MAT_1)).toBe(60);
    // Evento publicado para Orçamento
    expect(eventos).toEqual([
      {
        movimentacaoId: MOV_1,
        obraCodigo: "OBR-0001",
        materialId: MAT_1,
        quantidade: 15,
        atividadeId: ATIV_1,
        registradaEm: "2026-11-25T12:00:00.000Z",
      },
    ]);
  });

  it("efetiva transferência no destino somente após confirmação de recebimento (RF-MAT-08)", async () => {
    const repo = criarRepoFake(50, 0);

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
    expect(repo.saldoFisico).toBe(30);
    expect(repo.saldoDestino).toBe(0);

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
