import { it, expect } from "@jest/globals";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento, ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { RepositorioLinhasBase } from "./repositorio-linhas-base.ts";
import { consultarPlanoPublico, consultarReferenciasEapPublico } from "./consulta-publica.ts";

function ambiente() {
  const u: UsuarioAutenticado = {
    id: crypto.randomUUID(),
    nome: "Admin",
    email: null,
    perfis: ["administrador"],
  };
  const plano = {
    codigoObra: "OBR-1",
    etapas: [
      {
        id: "et-1",
        codigo: "PEX-ETA-0001",
        nome: "Fundações",
        ordem: 1,
        peso: 100,
        inicioPlanejado: "2027-01-10",
        terminoPlanejado: "2027-02-10",
      },
    ],
    atividades: [
      {
        id: "at-1",
        codigo: "PEX-ATI-0001",
        etapaId: "et-1",
        nome: "Escavação",
        inicioPlanejado: "2027-01-10",
        terminoPlanejado: "2027-01-20",
        peso: 100,
        prioridade: "Normal" as const,
        responsavelId: u.id,
        progresso: 0,
        cancelada: false,
      },
    ],
    dependencias: [],
    marcos: [],
  };
  const linha = {
    id: crypto.randomUUID(),
    nome: "Inicial",
    numero: 1,
    autorId: u.id,
    instante: "2026-11-20T18:00:00Z",
    plano,
  };
  let contexto: ContextoObraPlanejamento | undefined = {
    codigo: "OBR-1",
    nome: "Obra",
    inicioPrevisto: "2027-01-01",
    terminoPrevisto: "2027-12-31",
    situacao: "Concluída",
    usuario: { id: u.id, ativo: true, administrador: true, gestor: false },
    papeis: [],
  };
  const obras: ConsultaObrasPlanejamento = {
    consultarContexto: async (_o, _u, b) => {
      expect(b).toBe(true);
      return contexto;
    },
    listarContextos: async () => [],
  };
  const repo: RepositorioLinhasBase = {
    transacionar: async (f) =>
      f({
        estado: async () => ({ plano, ultimoNumero: 1 }),
        consultar: async (obra, id) => (obra === "OBR-1" && id === linha.id ? linha : undefined),
        listar: async () => [],
        inserir: async () => {
          throw new Error("Consulta não pode gravar");
        },
      }),
  };
  return {
    u,
    plano,
    linha,
    obras,
    repo,
    setContexto: (c: ContextoObraPlanejamento | undefined) => {
      contexto = c;
    },
    get contexto() {
      return contexto!;
    },
  };
}

it("oferece plano vigente e cópia da Obra sem escrita, inclusive encerrada", async () => {
  const t = ambiente();
  expect(await consultarPlanoPublico(t.obras, t.repo, t.u, "OBR-1")).toEqual({
    tipo: "PlanoDisponibilizado",
    plano: t.plano,
  });
  expect(await consultarPlanoPublico(t.obras, t.repo, t.u, "OBR-1", t.linha.id)).toEqual({
    tipo: "LinhaDisponibilizada",
    linhaBase: t.linha,
  });
});

it("não autentica identidade ausente nem revela Obra sem acesso", async () => {
  const t = ambiente();
  expect((await consultarPlanoPublico(t.obras, t.repo, undefined, "OBR-1")).tipo).toBe(
    "NaoAutenticado",
  );
  t.setContexto(undefined);
  expect((await consultarPlanoPublico(t.obras, t.repo, t.u, "OUTRA")).tipo).toBe("AcessoNegado");
});

it("Cliente não recebe estrutura detalhada pela porta interna", async () => {
  const t = ambiente();
  t.setContexto({
    ...t.contexto,
    usuario: { ...t.contexto.usuario, administrador: false },
    papeis: ["Cliente"],
  });
  expect((await consultarPlanoPublico(t.obras, t.repo, t.u, "OBR-1")).tipo).toBe("AcessoNegado");
});

it("não mistura identificador de linha com outra Obra e trata id inválido", async () => {
  const t = ambiente();
  t.setContexto({ ...t.contexto, codigo: "OUTRA" });
  expect((await consultarPlanoPublico(t.obras, t.repo, t.u, "OUTRA", t.linha.id)).tipo).toBe(
    "NaoEncontrada",
  );
  expect((await consultarPlanoPublico(t.obras, t.repo, t.u, "OBR-1", "inválido")).tipo).toBe(
    "NaoEncontrada",
  );
});

it("disponibiliza referências enxutas da EAP para Responsável financeiro e recusa Cliente ou sem vínculo", async () => {
  const t = ambiente();
  const financeiro: UsuarioAutenticado = {
    id: crypto.randomUUID(),
    nome: "Financeiro",
    email: null,
    perfis: ["padrao"],
  };

  t.setContexto({
    ...t.contexto,
    usuario: { id: financeiro.id, ativo: true, administrador: false, gestor: false },
    papeis: ["Responsável financeiro"],
  });

  expect(await consultarPlanoPublico(t.obras, t.repo, financeiro, "OBR-1")).toEqual({
    tipo: "AcessoNegado",
  });

  expect(await consultarReferenciasEapPublico(t.obras, t.repo, financeiro, "OBR-1")).toEqual({
    tipo: "ReferenciasDisponibilizadas",
    etapas: [{ id: "et-1", codigo: "PEX-ETA-0001", nome: "Fundações", ordem: 1 }],
    atividades: [
      {
        id: "at-1",
        codigo: "PEX-ATI-0001",
        etapaId: "et-1",
        nome: "Escavação",
        cancelada: false,
      },
    ],
  });

  t.setContexto({
    ...t.contexto,
    usuario: { id: financeiro.id, ativo: true, administrador: false, gestor: false },
    papeis: ["Cliente"],
  });
  expect(await consultarReferenciasEapPublico(t.obras, t.repo, financeiro, "OBR-1")).toEqual({
    tipo: "AcessoNegado",
  });

  t.setContexto(undefined);
  expect(await consultarReferenciasEapPublico(t.obras, t.repo, financeiro, "OBR-1")).toEqual({
    tipo: "AcessoNegado",
  });
});
