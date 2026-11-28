import { it, expect } from "@jest/globals";
import {
  alocarPessoas,
  consultarAlocacoes,
  disponibilidadePessoa,
  type ServicosAlocacao,
} from "./alocar-pessoas.ts";
import { fonteDisponibilidadePessoas } from "./fonte-disponibilidade.ts";
import { sobrepoe, type Alocacao } from "../entity/alocacao.ts";
import type { Catalogo } from "../entity/cadastros.ts";
import type { ContextoObraPlanejamento } from "./fontes-alocacao.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
const id = () => crypto.randomUUID();
function ambiente() {
  const usuario: UsuarioAutenticado = {
    id: id(),
    nome: "Admin",
    email: null,
    perfis: ["administrador"],
  };
  const pessoaId = id(),
    segunda = id(),
    equipeId = id(),
    atividadeId = id(),
    etapaId = id();
  const catalogo: Catalogo = {
    pessoas: [pessoaId, segunda].map((id, i) => ({
      id,
      nome: `Pessoa ${i + 1}`,
      cpf: i ? "11144477735" : "52998224725",
      funcaoId: etapaId,
      diariaCentavos: 10000,
      ativo: true,
      versao: 1,
      qualificacoes: [{ tipo: "NR-35", validade: null }],
    })),
    equipes: [
      {
        id: equipeId,
        nome: "Equipe Alfa",
        liderId: pessoaId,
        membros: [pessoaId, segunda],
        ativo: true,
        versao: 1,
        historico: [],
      },
    ],
    funcoes: [],
  };
  let agenda: Alocacao[] = [];
  let falha = false;
  const c: ContextoObraPlanejamento = {
    codigo: "OBRA",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Em execução",
    papeis: [],
    usuario: { id: usuario.id, ativo: true, administrador: true, gestor: false },
  };
  const dados = {
    chaveComando: id(),
    atividadeId,
    pessoaId,
    inicio: "2027-01-04",
    fim: "2027-01-08",
  };
  const plano = {
    codigoObra: "OBRA",
    etapas: [],
    atividades: [
      {
        id: atividadeId,
        etapaId,
        codigo: "PEX-ATI-0001",
        nome: "Escavação",
        inicioPlanejado: "2027-01-04",
        terminoPlanejado: "2027-01-08",
        peso: 1,
        prioridade: "Normal" as const,
        responsavelId: usuario.id,
        progresso: 0,
        cancelada: false,
      },
    ],
    dependencias: [],
    marcos: [],
  };
  const s: ServicosAlocacao = {
    repo: {
      transacionar: async (f) => {
        const copia = structuredClone(agenda);
        try {
          return await f();
        } catch (e) {
          agenda = copia;
          throw e;
        }
      },
      bloquearCatalogo: async () => {},
      catalogo: async () => catalogo,
      agenda: async () => agenda,
      imprimir: (v) => v,
      inserir: async (obra, _autor, d, pessoas, impressao) => {
        const novas = pessoas.map((p) => ({
          id: id(),
          codigo: "PES-ALO",
          obra,
          atividadeId: d.atividadeId,
          atividade: "ATV-1 Escavação (OBRA)",
          pessoaId: p.id,
          equipeId: d.equipeId ?? null,
          inicio: d.inicio,
          fim: d.fim,
          chaveComando: d.chaveComando,
          impressao,
        }));
        agenda.push(...novas);
        return novas.map((n) => n.id);
      },
    },
    obras: { consultarContexto: async () => c, listarContextos: async () => [c] },
    plano: {
      consultarReferenciasEap: async () => ({ tipo: "AcessoNegado" }),
      consultarPlano: async () => ({ tipo: "PlanoDisponibilizado", plano }),
      consultarIndicadores: async () => ({
        tipo: "IndicadoresDisponibilizados",
        progressoGeral: 0,
        atividadesAtrasadas: 0,
      }),
    },
    referencias: {
      registrar: async () => {
        if (falha) throw new Error("Referência recusada");
      },
    },
  };
  return {
    s,
    c,
    catalogo,
    plano,
    usuario,
    dados,
    pessoaId,
    segunda,
    equipeId,
    agenda: () => agenda,
    falhar: () => {
      falha = true;
    },
  };
}
it("intervalos são inclusivos e admitem períodos consecutivos", () => {
  expect(
    sobrepoe(
      { inicio: "2027-01-04", fim: "2027-01-08" },
      { inicio: "2027-01-08", fim: "2027-01-09" },
    ),
  ).toBe(true);
  expect(
    sobrepoe(
      { inicio: "2027-01-04", fim: "2027-01-08" },
      { inicio: "2027-01-09", fim: "2027-01-10" },
    ),
  ).toBe(false);
});
it("aloca Pessoa e repete o mesmo comando sem duplicar", async () => {
  const f = ambiente();
  const a = await alocarPessoas(f.s, f.usuario, "OBRA", f.dados);
  expect(a.tipo).toBe("AlocacaoGravada");
  expect(await alocarPessoas(f.s, f.usuario, "OBRA", f.dados)).toEqual(a);
  expect(f.agenda()).toHaveLength(1);
  expect(
    (await alocarPessoas(f.s, f.usuario, "OBRA", { ...f.dados, fim: "2027-01-09" })).tipo,
  ).toBe("ChaveReutilizada");
});
it("Equipe é integral e conflitos em outra Obra impedem todos os membros", async () => {
  const f = ambiente();
  await alocarPessoas(f.s, f.usuario, "OUTRA", f.dados);
  const d = { ...f.dados, pessoaId: undefined };
  const resultado = await alocarPessoas(f.s, f.usuario, "OBRA", {
    ...d,
    chaveComando: id(),
    equipeId: f.equipeId,
  });
  expect(resultado).toMatchObject({
    tipo: "ConflitoAgenda",
    conflitos: [{ atividade: "ATV-1 Escavação (OBRA)" }],
  });
  expect(f.agenda()).toHaveLength(1);
});
it("aloca uma linha por membro e não segue alterações posteriores da Equipe", async () => {
  const f = ambiente();
  const d = { ...f.dados, pessoaId: undefined };
  expect((await alocarPessoas(f.s, f.usuario, "OBRA", { ...d, equipeId: f.equipeId })).tipo).toBe(
    "AlocacaoGravada",
  );
  f.catalogo.equipes[0]!.membros = [];
  expect(f.agenda()).toHaveLength(2);
});
it("nega falta de vínculo, conta inativa e Gestor global sem papel na Obra", async () => {
  for (const caso of ["papel", "conta"]) {
    const f = ambiente();
    Object.assign(f.c.usuario, { administrador: false, gestor: true, ativo: caso !== "conta" });
    expect(
      (await alocarPessoas(f.s, { ...f.usuario, perfis: ["gestor"] }, "OBRA", f.dados)).tipo,
    ).toBe("AcessoNegado");
    expect(f.agenda()).toHaveLength(0);
  }
});
it("não grava Obra encerrada, Atividade cancelada ou Pessoa inativa", async () => {
  const f = ambiente();
  f.catalogo.pessoas[0]!.ativo = false;
  expect((await alocarPessoas(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe("PessoaInativa");
  f.catalogo.pessoas[0]!.ativo = true;
  f.plano.atividades[0]!.cancelada = true;
  expect((await alocarPessoas(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe("AtividadeCancelada");
  Object.assign(f.c, { situacao: "Concluída" });
  expect((await alocarPessoas(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe("ObraEncerrada");
});
it("rejeita dados inválidos e alvos de outra Obra", async () => {
  const f = ambiente();
  for (const d of [
    { ...f.dados, fim: "2027-01-01" },
    { ...f.dados, inicio: "2027-02-30" },
    { ...f.dados, equipeId: f.equipeId },
  ])
    expect((await alocarPessoas(f.s, f.usuario, "OBRA", d)).tipo).toBe("CamposInvalidos");
  expect(
    (await alocarPessoas(f.s, f.usuario, "OBRA", { ...f.dados, atividadeId: id() })).tipo,
  ).toBe("AtividadeInvalida");
});
it("falha na referência desfaz todas as linhas do lote", async () => {
  const f = ambiente();
  f.falhar();
  expect((await alocarPessoas(f.s, f.usuario, "OBRA", f.dados)).tipo).toBe("FalhaAoGravar");
  expect(f.agenda()).toHaveLength(0);
});
it("consulta de disponibilidade devolve qualificações e agenda sem CPF/diária", async () => {
  const f = ambiente();
  await alocarPessoas(f.s, f.usuario, "OBRA", f.dados);
  const r = await disponibilidadePessoa(f.s, f.usuario, "OBRA", f.pessoaId, {
    inicio: f.dados.inicio,
    fim: f.dados.fim,
  });
  expect(r).toMatchObject({
    tipo: "DisponibilidadeConsultada",
    disponivel: false,
    qualificacoes: [{ tipo: "NR-35", validade: null }],
  });
  expect(JSON.stringify(await consultarAlocacoes(f.s, f.usuario, "OBRA"))).not.toMatch(
    /cpf|diaria|impressao|autorId/,
  );
});
it("fonte conectada só informa impedimentos de Pessoas efetivamente alocadas", async () => {
  const f = ambiente();
  const fonte = fonteDisponibilidadePessoas(f.s.repo);
  const pedido = { obra: "OBRA", atividades: f.plano.atividades };
  expect(await fonte.consultar(pedido, new AbortController().signal)).toEqual({
    tipo: "Consultada",
    impedimentos: [],
  });
  await alocarPessoas(f.s, f.usuario, "OBRA", f.dados);
  f.catalogo.pessoas[0]!.ativo = false;
  expect(await fonte.consultar(pedido, new AbortController().signal)).toMatchObject({
    tipo: "Consultada",
    impedimentos: [{ tipo: "Indisponibilidade", recurso: { id: f.pessoaId } }],
  });
});

it("Gestor com perfil e vínculo ativo pode alocar; papel sem perfil não basta", async () => {
  const f = ambiente();
  Object.assign(f.c.usuario, { administrador: false, gestor: true });
  Object.assign(f.c, { papeis: ["Gestor da obra"] });
  expect(
    (await alocarPessoas(f.s, { ...f.usuario, perfis: ["gestor"] }, "OBRA", f.dados)).tipo,
  ).toBe("AlocacaoGravada");
  Object.assign(f.c.usuario, { gestor: false });
  expect(
    (await alocarPessoas(f.s, { ...f.usuario, perfis: ["padrao"] }, "OBRA", f.dados)).tipo,
  ).toBe("AcessoNegado");
});
