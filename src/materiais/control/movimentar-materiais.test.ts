import { describe, expect, it } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, ContextoObraPlanejamento } from "../../obras/api.ts";
import { Transferencia } from "../entity/transferencia.ts";
import {
  confirmarRecebimentoTransferencia,
  consultarDepositosDaObra,
  consultarTransferenciasPendentesDaObra,
  registrarEntradaMaterial,
  registrarTransferenciaMaterial,
} from "./movimentar-materiais.ts";
import type { RepositorioMateriais } from "./repositorio-materiais.ts";

const DEP_1 = "11111111-1111-4111-8111-111111111111";
const DEP_2 = "22222222-2222-4222-8222-222222222222";
const MAT_1 = "33333333-3333-4333-8333-333333333333";
const MOV_1 = "44444444-4444-4444-8444-444444444444";

const usuarioPadrao: UsuarioAutenticado = {
  id: "user-1",
  nome: "Operador",
  email: "op@obra.com",
  perfis: ["padrao"],
};

function criarContextoObra(
  opcoes: {
    situacao?: ContextoObraPlanejamento["situacao"];
    papeis?: ContextoObraPlanejamento["papeis"];
    gestor?: boolean;
    administrador?: boolean;
    semVinculo?: boolean;
  } = {},
): ConsultaObrasPlanejamento {
  return {
    async consultarContexto(codigo) {
      if (opcoes.semVinculo) return undefined;
      return {
        codigo,
        nome: "Obra Teste",
        inicioPrevisto: "2026-01-01",
        terminoPrevisto: "2026-12-31",
        situacao: opcoes.situacao ?? "Em execução",
        usuario: {
          id: "user-1",
          ativo: true,
          administrador: opcoes.administrador ?? false,
          gestor: opcoes.gestor ?? false,
        },
        papeis: opcoes.papeis ?? ["Integrante da equipe"],
      };
    },
    async listarContextos() {
      return [];
    },
  };
}

function criarRepoFake(
  saldoInicial = 50,
  obraTransferencia = "OBR-0001",
): RepositorioMateriais & {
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
    async listarDepositosDaObra(obraCodigo: string) {
      return [{ id: DEP_1, obraCodigo, nome: "Central", ativo: true }];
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
    async confirmarRecebimentoTransferencia(obraCodigo: string, _dados: unknown, userId: string) {
      const transf = new Transferencia({
        id: MOV_1,
        obraCodigo: obraTransferencia,
        materialId: MAT_1,
        depositoOrigemId: DEP_1,
        depositoDestinoId: DEP_2,
        quantidade: 20,
        confirmadaRecebimento: estado.confirmada,
        confirmadaPorId: null,
        confirmadaEm: null,
      });
      const res = transf.confirmarRecebimento(obraCodigo, userId);
      if (!res.ok) return { erro: res.erro };
      estado.confirmada = true;
      estado.saldoDestino += 20;
      return { ok: true as const };
    },
  };
  return estado;
}

describe("UC-MAT-01: Regras de negócio, RF-OBR-36 e segurança entre Obras", () => {
  it("RF-OBR-36: rejeita papel 'Gestor da obra' sem perfil global Gestor", async () => {
    const repo = criarRepoFake(10);
    const obrasSemPerfilGestor = criarContextoObra({
      papeis: ["Gestor da obra"],
      gestor: false,
      administrador: false,
    });

    const res = await registrarEntradaMaterial(repo, obrasSemPerfilGestor, usuarioPadrao, {
      obraCodigo: "OBR-0001",
      depositoId: DEP_1,
      materialId: MAT_1,
      quantidade: 10,
    });
    expect(res).toEqual({ tipo: "SemPermissao" });

    const obrasComPerfilGestor = criarContextoObra({
      papeis: ["Gestor da obra"],
      gestor: true,
    });
    const resOk = await registrarEntradaMaterial(repo, obrasComPerfilGestor, usuarioPadrao, {
      obraCodigo: "OBR-0001",
      depositoId: DEP_1,
      materialId: MAT_1,
      quantidade: 10,
    });
    expect(resOk).toEqual({ tipo: "Registrada", id: MOV_1 });
  });

  it("bloqueia consultas GET de depósitos e transferências quando usuário não tem vínculo ou foi revogado", async () => {
    const repo = criarRepoFake();
    const semVinculo = criarContextoObra({ semVinculo: true });
    const revogado = criarContextoObra({ papeis: [] });

    expect(await consultarDepositosDaObra(repo, semVinculo, usuarioPadrao, "OBR-0001")).toEqual({
      tipo: "SemPermissao",
    });
    expect(
      await consultarTransferenciasPendentesDaObra(repo, revogado, usuarioPadrao, "OBR-0001"),
    ).toEqual({ tipo: "SemPermissao" });
  });

  it("impede confirmar transferência de outra Obra usando rota de Obra autorizada", async () => {
    const repo = criarRepoFake(50, "OBR-0002");
    const res = await confirmarRecebimentoTransferencia(
      repo,
      criarContextoObra(),
      usuarioPadrao,
      "OBR-0001",
      { movimentacaoId: MOV_1 },
    );

    expect(res.tipo).toBe("RegraNegocio");
    expect(repo.confirmada).toBe(false);
    expect(repo.saldoDestino).toBe(0);
  });

  it("efetiva transferência na mesma Obra somente após confirmação de recebimento", async () => {
    const repo = criarRepoFake(50, "OBR-0001");

    const envio = await registrarTransferenciaMaterial(repo, criarContextoObra(), usuarioPadrao, {
      obraCodigo: "OBR-0001",
      depositoOrigemId: DEP_1,
      depositoDestinoId: DEP_2,
      materialId: MAT_1,
      quantidade: 20,
    });
    expect(envio).toEqual({ tipo: "Registrada", id: MOV_1 });
    expect(repo.saldoOrigem).toBe(30);
    expect(repo.saldoDestino).toBe(0);

    const conf = await confirmarRecebimentoTransferencia(
      repo,
      criarContextoObra(),
      usuarioPadrao,
      "OBR-0001",
      { movimentacaoId: MOV_1 },
    );
    expect(conf).toEqual({ tipo: "Confirmada", id: MOV_1 });
    expect(repo.saldoDestino).toBe(20);
  });
});
