import { it, expect } from "@jest/globals";
import {
  receberRealocacao,
  consultarRealocacoes,
  atenderRealocacao,
  type ServicosRealocacao,
} from "./manter-realocacao.ts";
import type { SolicitacaoRealocacao } from "../entity/realocacao.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "./fontes-alocacao.ts";
function ambiente() {
  const id = () => crypto.randomUUID(),
    usuario: UsuarioAutenticado = {
      id: id(),
      nome: "Admin",
      email: null,
      perfis: ["administrador"],
    };
  const evento = {
    tipo: "OcorrenciaMaoDeObra" as const,
    chaveOrigem: "CTL-OCO-001",
    ocorrenciaId: id(),
    obra: "OBRA",
    atividadeId: id(),
    motivo: "Equipe indisponível no canteiro",
  };
  const contexto: ContextoObraPlanejamento = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    usuario: { id: usuario.id, ativo: true, administrador: true, gestor: false },
    papeis: [],
  };
  let linhas: SolicitacaoRealocacao[] = [];
  let ativa = true,
    falhar = false;
  const s: ServicosRealocacao = {
    repo: {
      exigirTransacao: () => {
        if (!ativa) throw new Error("Transação de origem ausente");
      },
      transacionar: async (f) => {
        const copia = structuredClone(linhas);
        try {
          return await f();
        } catch (e) {
          linhas = copia;
          throw e;
        }
      },
      listar: async (obra) => linhas.filter((l) => l.obra === obra),
      buscarOrigem: async (chave, ocorrencia) =>
        linhas.filter((l) => l.chaveOrigem === chave || l.ocorrenciaId === ocorrencia),
      imprimir: (v) => v,
      inserir: async (e, impressao) => {
        const l: SolicitacaoRealocacao = {
          id: id(),
          obra: e.obra,
          atividadeId: e.atividadeId,
          ocorrenciaId: e.ocorrenciaId,
          chaveOrigem: e.chaveOrigem,
          motivo: e.motivo,
          recebidaEm: "2026-11-26T12:00:00Z",
          situacao: "Pendente",
          atendidaPor: null,
          atendidaEm: null,
          impressao,
        };
        linhas.push(l);
        return l.id;
      },
      atender: async (id, obra, autor) => {
        const l = linhas.find((l) => l.id === id && l.obra === obra)!;
        l.situacao = "Atendida";
        l.atendidaPor = autor;
        l.atendidaEm = "2026-11-26T12:01:00Z";
        return l;
      },
    },
    obras: { consultarContexto: async () => contexto, listarContextos: async () => [contexto] },
    plano: {
      consultarReferenciasEap: async () => ({ tipo: "AcessoNegado" }),
      consultarPlano: async () => ({
        tipo: "PlanoDisponibilizado",
        plano: {
          codigoObra: "OBRA",
          etapas: [],
          dependencias: [],
          marcos: [],
          atividades: [
            {
              id: evento.atividadeId,
              etapaId: id(),
              codigo: "PEX-ATI-0001",
              nome: "Escavação",
              inicioPlanejado: "2027-01-04",
              terminoPlanejado: "2027-01-08",
              peso: 1,
              prioridade: "Normal",
              responsavelId: usuario.id,
              progresso: 0,
              cancelada: false,
            },
          ],
        },
      }),
      consultarIndicadores: async () => ({ tipo: "AcessoNegado" }),
    },
    referencias: {
      registrar: async () => {
        if (falhar) throw new Error("Falha na referência");
      },
    },
  };
  return {
    s,
    usuario,
    evento,
    contexto,
    linhas: () => linhas,
    fora: () => {
      ativa = false;
    },
    falhar: () => {
      falhar = true;
    },
  };
}
it("recebe uma solicitação por ocorrência e repete sem recriar", async () => {
  const f = ambiente();
  const r = await receberRealocacao(f.s, f.usuario, f.evento);
  expect(r.tipo).toBe("SolicitacaoRecebida");
  expect(await receberRealocacao(f.s, f.usuario, f.evento)).toEqual(r);
  expect(f.linhas()).toHaveLength(1);
});
it("rejeita chave com conteúdo diferente e ocorrência com chave diferente", async () => {
  const f = ambiente();
  await receberRealocacao(f.s, f.usuario, f.evento);
  expect(
    (await receberRealocacao(f.s, f.usuario, { ...f.evento, motivo: "Outro motivo" })).tipo,
  ).toBe("ChaveReutilizada");
  expect(
    (await receberRealocacao(f.s, f.usuario, { ...f.evento, chaveOrigem: "OUTRA" })).tipo,
  ).toBe("ChaveReutilizada");
});
it("exige transação de origem antes de gravar", async () => {
  const f = ambiente();
  f.fora();
  await expect(receberRealocacao(f.s, f.usuario, f.evento)).rejects.toThrow("Transação");
  expect(f.linhas()).toHaveLength(0);
});
it("falha na referência desfaz a solicitação", async () => {
  const f = ambiente();
  f.falhar();
  await expect(receberRealocacao(f.s, f.usuario, f.evento)).rejects.toThrow();
  expect(f.linhas()).toHaveLength(0);
});
it("só Gestor vinculado ou Administrador consulta e atende", async () => {
  const f = ambiente();
  await receberRealocacao(f.s, f.usuario, f.evento);
  Object.assign(f.contexto.usuario, { administrador: false, gestor: true });
  expect((await consultarRealocacoes(f.s, f.usuario, "OBRA")).tipo).toBe("AcessoNegado");
  Object.assign(f.contexto, { papeis: ["Gestor da obra"] });
  expect((await consultarRealocacoes(f.s, f.usuario, "OBRA")).tipo).toBe("RealocacoesConsultadas");
  Object.assign(f.contexto.usuario, { gestor: false });
  expect((await atenderRealocacao(f.s, f.usuario, "OBRA", f.linhas()[0]!.id)).tipo).toBe(
    "AcessoNegado",
  );
});
it("atendimento preserva origem e reenvio mantém autor e horário originais", async () => {
  const f = ambiente();
  await receberRealocacao(f.s, f.usuario, f.evento);
  const l = f.linhas()[0]!;
  const primeiro = await atenderRealocacao(f.s, f.usuario, "OBRA", l.id);
  expect(primeiro).toMatchObject({
    tipo: "SolicitacaoAtendida",
    solicitacao: { motivo: f.evento.motivo, situacao: "Atendida", atendidaPor: f.usuario.id },
  });
  expect(
    await atenderRealocacao(f.s, { ...f.usuario, id: crypto.randomUUID() }, "OBRA", l.id),
  ).toEqual(primeiro);
  expect(await receberRealocacao(f.s, f.usuario, f.evento)).toEqual({
    tipo: "SolicitacaoRecebida",
    id: l.id,
  });
  expect(l.situacao).toBe("Atendida");
});
it("não atende ID de outra Obra e bloqueia novas operações na Obra encerrada", async () => {
  const f = ambiente();
  await receberRealocacao(f.s, f.usuario, f.evento);
  const id = f.linhas()[0]!.id;
  expect((await atenderRealocacao(f.s, f.usuario, "OUTRA", id)).tipo).toBe("NaoEncontrada");
  Object.assign(f.contexto, { situacao: "Concluída" });
  expect((await atenderRealocacao(f.s, f.usuario, "OBRA", id)).tipo).toBe("ObraEncerrada");
  expect((await consultarRealocacoes(f.s, f.usuario, "OBRA")).tipo).toBe("RealocacoesConsultadas");
  expect(
    (
      await receberRealocacao(f.s, f.usuario, {
        ...f.evento,
        chaveOrigem: "NOVA",
        ocorrenciaId: crypto.randomUUID(),
      })
    ).tipo,
  ).toBe("ObraEncerrada");
});
it("valida evento e a Atividade antes de receber", async () => {
  const f = ambiente();
  expect((await receberRealocacao(f.s, f.usuario, { ...f.evento, motivo: "" })).tipo).toBe(
    "CamposInvalidos",
  );
  expect(
    (await receberRealocacao(f.s, f.usuario, { ...f.evento, atividadeId: crypto.randomUUID() }))
      .tipo,
  ).toBe("AtividadeInvalida");
  expect((await receberRealocacao(f.s, undefined, f.evento)).tipo).toBe("AcessoNegado");
});
