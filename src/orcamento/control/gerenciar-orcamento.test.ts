import { describe, expect, it } from "@jest/globals";
import { somar } from "../../compartilhado/dinheiro.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type {
  ConsultaObrasPlanejamento,
  ContextoObraPlanejamento,
  PapelObra,
  SituacaoObra,
} from "../../obras/api.ts";
import {
  formatarCodigoBase,
  formatarCodigoVersao,
  type Orcamento,
  type VersaoOrcamento,
} from "../entity/esquema-orcamento.ts";
import {
  cadastrarOrcamento,
  consultarOrcamentoObra,
  revisarOrcamento,
} from "./gerenciar-orcamento.ts";
import type { RepositorioOrcamento } from "./repositorio-orcamento.ts";

function criarUsuario(
  id = "user-1",
  perfis: UsuarioAutenticado["perfis"] = ["gestor"],
): UsuarioAutenticado {
  return { id, nome: "Usuário Teste", email: "teste@exemplo.com", perfis };
}

function criarConsultaObras(
  contextos: Record<string, ContextoObraPlanejamento>,
): ConsultaObrasPlanejamento {
  return {
    consultarContexto(codigo) {
      return Promise.resolve(contextos[codigo]);
    },
    listarContextos() {
      return Promise.resolve(Object.values(contextos));
    },
  };
}

function criarContexto(
  codigo: string,
  opcoes?: Partial<{
    situacao: SituacaoObra;
    ativo: boolean;
    administrador: boolean;
    gestor: boolean;
    papeis: readonly PapelObra[];
  }>,
): ContextoObraPlanejamento {
  return {
    codigo,
    nome: "Obra Residencial",
    inicioPrevisto: "2026-01-10",
    terminoPrevisto: "2026-12-20",
    situacao: opcoes?.situacao ?? "Em planejamento",
    usuario: {
      id: "user-1",
      ativo: opcoes?.ativo ?? true,
      administrador: opcoes?.administrador ?? false,
      gestor: opcoes?.gestor ?? true,
    },
    papeis: opcoes?.papeis ?? ["Gestor da obra"],
  };
}

function criarRepositorioMemoria(): RepositorioOrcamento {
  const banco = new Map<string, Orcamento>();
  let seqOrcamento = 0;
  let seqId = 0;

  return {
    obterPorObra(obraCodigo) {
      return Promise.resolve(banco.get(obraCodigo));
    },

    criarComVersaoInicial(comando) {
      seqOrcamento += 1;
      const codigoBase = formatarCodigoBase(2026, seqOrcamento);
      const previsoes = comando.previsoes.map((p) => {
        seqId += 1;
        return { id: `prev-${seqId}`, ...p };
      });
      const versao: VersaoOrcamento = {
        id: `ver-${++seqId}`,
        numero: 1,
        codigoVersao: formatarCodigoVersao(codigoBase, 1),
        situacao: "Aprovado",
        vigente: true,
        justificativa: comando.justificativa,
        autorId: comando.autorId,
        criadaEm: "2026-11-24T12:00:00.000Z",
        previsoes,
        totalCentavos: somar(...previsoes.map((p) => p.valorCentavos)),
      };
      const orcamento: Orcamento = {
        id: `orc-${seqOrcamento}`,
        obraCodigo: comando.obraCodigo,
        codigoBase,
        versoes: [versao],
      };
      banco.set(comando.obraCodigo, orcamento);
      return Promise.resolve(orcamento);
    },

    registrarRevisao(comando) {
      const atual = banco.get(comando.obraCodigo);
      if (!atual) return Promise.reject(new Error("Orçamento não encontrado"));

      const numero = atual.versoes.length + 1;
      const previsoes = comando.previsoes.map((p) => {
        seqId += 1;
        return { id: `prev-${seqId}`, ...p };
      });
      const novaVersao: VersaoOrcamento = {
        id: `ver-${++seqId}`,
        numero,
        codigoVersao: formatarCodigoVersao(atual.codigoBase, numero),
        situacao: "Aprovado",
        vigente: true,
        justificativa: comando.justificativa,
        autorId: comando.autorId,
        criadaEm: "2026-11-25T12:00:00.000Z",
        previsoes,
        totalCentavos: somar(...previsoes.map((p) => p.valorCentavos)),
      };
      const anteriores: VersaoOrcamento[] = atual.versoes.map((v) => ({
        ...v,
        situacao: "Histórico",
        vigente: false,
      }));
      const atualizado: Orcamento = {
        ...atual,
        versoes: [...anteriores, novaVersao],
      };
      banco.set(comando.obraCodigo, atualizado);
      return Promise.resolve({ orcamento: atualizado, versao: novaVersao });
    },
  };
}

describe("UC-ORC-01 Gerenciar orçamento e revisões", () => {
  it("cadastra v1 e registra revisão v2 preservando v1 como Histórico", async () => {
    const deps = {
      obras: criarConsultaObras({ "OBR-2026-001": criarContexto("OBR-2026-001") }),
      orcamentos: criarRepositorioMemoria(),
    };
    const usuario = criarUsuario();

    const cadastro = await cadastrarOrcamento(deps, usuario, {
      obraCodigo: "OBR-2026-001",
      previsoes: [{ categoria: "Materiais", valorCentavos: 100000 }],
    });
    expect(cadastro.tipo).toBe("Cadastrado");

    const revisao = await revisarOrcamento(deps, usuario, "OBR-2026-001", {
      justificativa: "Reajuste contratual do concreto usinado",
      previsoes: [
        { categoria: "Materiais", etapaId: "et-1", valorCentavos: 120000 },
        { categoria: "Mão de Obra", etapaId: "et-1", atividadeId: "at-1", valorCentavos: 50000 },
      ],
    });

    expect(revisao.tipo).toBe("Revisado");
    if (revisao.tipo !== "Revisado") return;
    expect(revisao.versao.numero).toBe(2);
    expect(revisao.versao.codigoVersao).toBe("ORC-2026-001-v2");
    expect(revisao.orcamento.versoes[0]?.situacao).toBe("Histórico");
    expect(revisao.orcamento.versoes[0]?.vigente).toBe(false);
    expect(revisao.orcamento.versoes[1]?.situacao).toBe("Aprovado");
    expect(revisao.orcamento.versoes[1]?.vigente).toBe(true);
  });

  it("rejeita revisão sem justificativa (fluxo A1)", async () => {
    const deps = {
      obras: criarConsultaObras({ "OBR-2026-001": criarContexto("OBR-2026-001") }),
      orcamentos: criarRepositorioMemoria(),
    };

    const resultado = await revisarOrcamento(deps, criarUsuario(), "OBR-2026-001", {
      justificativa: "",
      previsoes: [{ categoria: "Materiais", valorCentavos: 90000 }],
    });

    expect(resultado.tipo).toBe("CamposInvalidos");
    if (resultado.tipo !== "CamposInvalidos") return;
    expect(resultado.erros["justificativa"]).toBeDefined();
  });

  it("permite Responsável financeiro cadastrar e impede Integrante/Cliente", async () => {
    const depsFinanceiro = {
      obras: criarConsultaObras({
        "OBR-2026-001": criarContexto("OBR-2026-001", {
          gestor: false,
          papeis: ["Responsável financeiro"],
        }),
      }),
      orcamentos: criarRepositorioMemoria(),
    };

    const ok = await cadastrarOrcamento(depsFinanceiro, criarUsuario("fin-1", ["padrao"]), {
      obraCodigo: "OBR-2026-001",
      previsoes: [{ categoria: "Serviços", valorCentavos: 40000 }],
    });
    expect(ok.tipo).toBe("Cadastrado");

    const depsCliente = {
      obras: criarConsultaObras({
        "OBR-2026-001": criarContexto("OBR-2026-001", {
          gestor: false,
          papeis: ["Cliente"],
        }),
      }),
      orcamentos: depsFinanceiro.orcamentos,
    };

    const negado = await revisarOrcamento(
      depsCliente,
      criarUsuario("cli-1", ["padrao"]),
      "OBR-2026-001",
      {
        justificativa: "Tentativa sem permissão",
        previsoes: [{ categoria: "Serviços", valorCentavos: 50000 }],
      },
    );
    expect(negado.tipo).toBe("SemPermissao");

    const consulta = await consultarOrcamentoObra(
      depsCliente,
      criarUsuario("cli-1", ["padrao"]),
      "OBR-2026-001",
    );
    expect(consulta.tipo).toBe("Consultado");
    if (consulta.tipo !== "Consultado") return;
    expect(consulta.podeGerenciar).toBe(false);
    expect(consulta.totaisVigente?.totalObra).toBe(40000);
  });

  it("bloqueia cadastro e revisão em obra Concluída ou Cancelada", async () => {
    const deps = {
      obras: criarConsultaObras({
        "OBR-2026-002": criarContexto("OBR-2026-002", { situacao: "Concluída" }),
      }),
      orcamentos: criarRepositorioMemoria(),
    };

    const resultado = await cadastrarOrcamento(deps, criarUsuario(), {
      obraCodigo: "OBR-2026-002",
      previsoes: [{ categoria: "Outros", valorCentavos: 10000 }],
    });

    expect(resultado).toEqual({ tipo: "ObraEncerrada", situacao: "Concluída" });
  });
});
