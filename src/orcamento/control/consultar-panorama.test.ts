import { describe, expect, test } from "@jest/globals";
import { centavos } from "../../compartilhado/dinheiro.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type {
  ConsultaObrasPlanejamento,
  ContextoObraPlanejamento,
  PapelObra,
  SituacaoObra,
} from "../../obras/api.ts";
import type { ConsultaPlanejamento } from "../../planejamento/api.ts";
import type { AlertaFinanceiro, Apropriacao, Custo } from "../entity/esquema-custo.ts";
import type { Orcamento } from "../entity/esquema-orcamento.ts";
import { consultarPanoramaFinanceiro, obterIndicadorFinanceiroObra } from "./consultar-panorama.ts";
import type { RepositorioCustos } from "./repositorio-custos.ts";
import type { RepositorioOrcamento } from "./repositorio-orcamento.ts";

function criarUsuario(
  id = "11111111-1111-4111-8111-111111111111",
  perfis: UsuarioAutenticado["perfis"] = ["padrao"],
): UsuarioAutenticado {
  return {
    id,
    nome: "Usuário Teste",
    email: "teste@exemplo.com",
    perfis,
  };
}

function criarContexto(
  usuario: UsuarioAutenticado,
  papeis: readonly PapelObra[],
  situacao: SituacaoObra = "Em execução",
): ContextoObraPlanejamento {
  return {
    codigo: "OBR-2026-001",
    nome: "Obra Panorama Teste",
    situacao,
    inicioPrevisto: "2026-01-01",
    terminoPrevisto: "2026-12-31",
    usuario: {
      id: usuario.id,
      ativo: true,
      administrador: usuario.perfis.includes("administrador"),
      gestor: usuario.perfis.includes("gestor"),
    },
    papeis,
  };
}

const ETAPA_ID = "22222222-2222-4222-8222-222222222222";
const ATIVIDADE_ID = "33333333-3333-4333-8333-333333333333";

const planejamentoStub = {
  consultarReferenciasEap: async () => ({
    tipo: "ReferenciasDisponibilizadas" as const,
    etapas: [{ id: ETAPA_ID, codigo: "PEX-ETA-001", nome: "Fundação", ordem: 1 }],
    atividades: [
      {
        id: ATIVIDADE_ID,
        codigo: "PEX-ATI-0001",
        etapaId: ETAPA_ID,
        nome: "Escavação",
        cancelada: false,
      },
    ],
  }),
} as unknown as ConsultaPlanejamento;

describe("UC-ORC-03 — Consultar panorama financeiro e alertas de desvio", () => {
  const orcamentoStub = {
    obterPorObra: async () =>
      ({
        codigoBase: "ORC-2026-001",
        versoes: [
          {
            codigoVersao: "ORC-2026-001-v1",
            vigente: true,
            previsoes: [
              {
                categoria: "Materiais",
                etapaId: ETAPA_ID,
                atividadeId: ATIVIDADE_ID,
                valorCentavos: centavos(100000),
              },
              {
                categoria: "Mão de Obra",
                etapaId: null,
                atividadeId: null,
                valorCentavos: centavos(50000),
              },
            ],
          },
        ],
      }) as unknown as Orcamento,
  } as unknown as RepositorioOrcamento;

  const custosLista: readonly Custo[] = [
    {
      id: "custo-1",
      codigo: "CST-2026-000001",
      obraCodigo: "OBR-2026-001",
      categoria: "Materiais",
      etapaId: ETAPA_ID,
      atividadeId: ATIVIDADE_ID,
      dataFato: "2026-11-10",
      origem: "COM",
      chave: "PC-01",
      situacao: "Comprometido",
      valorCentavos: centavos(40000),
      pedidoReferencia: null,
      estornadoId: null,
      justificativa: null,
      autorId: "11111111-1111-4111-8111-111111111111",
      criadoEm: "2026-11-10T10:00:00.000Z",
    },
    {
      id: "custo-2",
      codigo: "CST-2026-000002",
      obraCodigo: "OBR-2026-001",
      categoria: "Materiais",
      etapaId: ETAPA_ID,
      atividadeId: ATIVIDADE_ID,
      dataFato: "2026-11-15",
      origem: "COM",
      chave: "REC-01",
      situacao: "Realizado",
      valorCentavos: centavos(80000),
      pedidoReferencia: null,
      estornadoId: null,
      justificativa: null,
      autorId: "11111111-1111-4111-8111-111111111111",
      criadoEm: "2026-11-15T10:00:00.000Z",
    },
  ];

  const alertasLista: readonly AlertaFinanceiro[] = [
    {
      id: "alerta-1",
      obraCodigo: "OBR-2026-001",
      etapaId: ETAPA_ID,
      atividadeId: ATIVIDADE_ID,
      origem: "CTL",
      chave: "OCO-01",
      estimativaCentavos: centavos(25000),
      mensagem: "Retrabalho por chuva intensa na escavação",
      criadoEm: "2026-11-16T12:00:00.000Z",
    },
  ];

  const custosStub = {
    listarPorObra: async () => custosLista,
    listarApropriacoesPorObra: async (): Promise<readonly Apropriacao[]> => [],
    listarAlertasPorObra: async () => alertasLista,
  } as unknown as RepositorioCustos;

  test("consolida valores, detecta desvios por categoria/EAP e exibe alertas de ocorrência sem somá-los aos custos", async () => {
    const gestor = criarUsuario("11111111-1111-4111-8111-111111111111", ["gestor"]);
    const obras = {
      consultarContexto: async () => criarContexto(gestor, ["Gestor da obra"]),
      listarContextos: async () => [],
    } as unknown as ConsultaObrasPlanejamento;

    const resultado = await consultarPanoramaFinanceiro(
      {
        obras,
        orcamentos: orcamentoStub,
        custos: custosStub,
        planejamento: planejamentoStub,
      },
      gestor,
      "OBR-2026-001",
    );

    expect(resultado.tipo).toBe("Consultado");
    if (resultado.tipo === "Consultado" && resultado.panorama.modo === "Completo") {
      expect(resultado.panorama.totais).toEqual({
        previstoCentavos: centavos(150000),
        comprometidoCentavos: centavos(40000),
        realizadoCentavos: centavos(80000),
        saldoCentavos: centavos(30000),
        emDesvio: false,
      });

      const materiais = resultado.panorama.porCategoria.find((c) => c.categoria === "Materiais");
      expect(materiais).toMatchObject({
        previstoCentavos: centavos(100000),
        comprometidoCentavos: centavos(40000),
        realizadoCentavos: centavos(80000),
        saldoCentavos: centavos(-20000),
        emDesvio: true,
      });

      expect(resultado.panorama.alertasDesvio.map((a) => a.nivel)).toEqual([
        "Categoria",
        "Etapa",
        "Atividade",
      ]);
      expect(resultado.panorama.alertasOcorrencia).toHaveLength(1);
    }
  });

  test("aplica filtros combinados e restringe Cliente à visão resumida (Tabela 68)", async () => {
    const integrante = criarUsuario("22222222-2222-4222-8222-222222222222", ["padrao"]);
    const cliente = criarUsuario("33333333-3333-4333-8333-333333333333", ["padrao"]);
    const semPapel = criarUsuario("44444444-4444-4444-8444-444444444444", ["padrao"]);

    const obras = {
      consultarContexto: async (_codigo: string, u: UsuarioAutenticado) => {
        if (u.id === integrante.id) return criarContexto(u, ["Integrante da equipe"]);
        if (u.id === cliente.id) return criarContexto(u, ["Cliente"]);
        return criarContexto(u, []);
      },
      listarContextos: async () => [],
    } as unknown as ConsultaObrasPlanejamento;

    const filtrado = await consultarPanoramaFinanceiro(
      {
        obras,
        orcamentos: orcamentoStub,
        custos: custosStub,
        planejamento: planejamentoStub,
      },
      integrante,
      "OBR-2026-001",
      { categoria: "Mão de Obra" },
    );

    expect(filtrado.tipo).toBe("Consultado");
    if (filtrado.tipo === "Consultado" && filtrado.panorama.modo === "Completo") {
      expect(filtrado.panorama.totais.previstoCentavos).toBe(centavos(50000));
      expect(filtrado.panorama.totais.realizadoCentavos).toBe(centavos(0));
      expect(filtrado.panorama.alertasDesvio).toHaveLength(0);
    }

    const visaoCliente = await consultarPanoramaFinanceiro(
      {
        obras,
        orcamentos: orcamentoStub,
        custos: custosStub,
        planejamento: planejamentoStub,
      },
      cliente,
      "OBR-2026-001",
    );

    expect(visaoCliente.tipo).toBe("Consultado");
    if (visaoCliente.tipo === "Consultado") {
      expect(visaoCliente.panorama.modo).toBe("Resumido");
      expect("porCategoria" in visaoCliente.panorama).toBe(false);
      expect("alertasDesvio" in visaoCliente.panorama).toBe(false);
    }

    const bloqueado = await consultarPanoramaFinanceiro(
      {
        obras,
        orcamentos: orcamentoStub,
        custos: custosStub,
        planejamento: planejamentoStub,
      },
      semPapel,
      "OBR-2026-001",
    );
    expect(bloqueado.tipo).toBe("AcessoNegado");

    const indicador = await obterIndicadorFinanceiroObra(
      { orcamentos: orcamentoStub, custos: custosStub },
      "OBR-2026-001",
    );
    expect(indicador).toEqual({
      previstoCentavos: centavos(150000),
      comprometidoCentavos: centavos(40000),
      realizadoCentavos: centavos(80000),
    });
  });
});
