import { describe, expect, it } from "@jest/globals";
import type { PerfilAcesso, UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { ObraAplicacao } from "./obra-aplicacao.ts";
import { repositorioObrasEmMemoria } from "./repositorio-obras-em-memoria.ts";

const HOJE = "2027-03-15";
const JUSTIFICATIVA = "Falta de verba do proprietário";

function usuario(id: string, perfil: PerfilAcesso): UsuarioAutenticado {
  return { id, nome: id, email: null, perfis: [perfil] };
}
const gestor = usuario("GESTOR-1", "gestor");

/** Obra OBR-1 cadastrada pelo gestor, em Em planejamento e versão 0. */
async function cenario() {
  const repositorio = repositorioObrasEmMemoria();
  await repositorio.cadastrar(
    {
      nome: "Residencial Jardim Rosa",
      tipo: "residencial",
      cidade: "Aracaju",
      uf: "SE",
      inicioPrevisto: "2027-01-10",
      terminoPrevisto: "2027-12-20",
    },
    gestor.id,
  );
  return { repositorio, aplicacao: new ObraAplicacao(repositorio, () => HOJE) };
}

describe("ObraAplicacao.alterarSituacao (UC-OBR-05)", () => {
  it("altera a situação, grava o histórico e avança a versão", async () => {
    const { repositorio, aplicacao } = await cenario();
    const resultado = await aplicacao.alterarSituacao(
      gestor,
      "OBR-1",
      "Cancelada",
      JUSTIFICATIVA,
      0,
    );

    expect(resultado).toEqual({
      tipo: "Transicionada",
      anterior: "Em planejamento",
      nova: "Cancelada",
    });
    expect(repositorio.estados.get("OBR-1")).toMatchObject({ situacao: "Cancelada", versao: 1 });
    expect(repositorio.historico).toEqual([
      {
        codigo: "OBR-1",
        autorId: gestor.id,
        operacao: "Alteração de situação", // RF-OBR-40
        atributos: { anterior: "Em planejamento", nova: "Cancelada", justificativa: JUSTIFICATIVA },
      },
    ]);
  });

  it("grava a data de hoje ao iniciar a obra (RF-OBR-24)", async () => {
    const { repositorio, aplicacao } = await cenario();
    repositorio.estados.set("OBR-1", { ...repositorio.estados.get("OBR-1")!, tecnicoId: "TEC-1" });
    await aplicacao.alterarSituacao(gestor, "OBR-1", "Em execução", undefined, 0);
    expect(repositorio.estados.get("OBR-1")?.inicioReal).toBe(HOJE);
  });

  it("devolve ObraNaoEncontrada para código inexistente", async () => {
    const { aplicacao } = await cenario();
    const resultado = await aplicacao.alterarSituacao(
      gestor,
      "OBR-9",
      "Cancelada",
      JUSTIFICATIVA,
      0,
    );
    expect(resultado.tipo).toBe("ObraNaoEncontrada");
  });

  it.each([
    ["usuário sem vínculo na obra", usuario("OUTRO-1", "gestor"), null],
    [
      "perfil padrão com papel Gestor da obra (RF-OBR-36)",
      usuario("PADRAO-1", "padrao"),
      "Gestor da obra",
    ],
    ["Responsável técnico", usuario("TECNICO-1", "padrao"), "Responsável técnico"],
  ] as const)("recusa %s (RF-OBR-37)", async (_descricao, ator, papel) => {
    const { repositorio, aplicacao } = await cenario();
    if (papel) repositorio.vinculos.push({ codigo: "OBR-1", usuarioId: ator.id, papel });
    const resultado = await aplicacao.alterarSituacao(ator, "OBR-1", "Cancelada", JUSTIFICATIVA, 0);
    expect(resultado.tipo).toBe("SemPermissao");
    expect(repositorio.historico).toEqual([]);
  });

  it("aceita Administrador sem vínculo", async () => {
    const { aplicacao } = await cenario();
    const administrador = usuario("ADMIN-1", "administrador");
    const resultado = await aplicacao.alterarSituacao(
      administrador,
      "OBR-1",
      "Cancelada",
      JUSTIFICATIVA,
      0,
    );
    expect(resultado.tipo).toBe("Transicionada");
  });

  it("recusa com Conflito se outro usuário alterou a obra antes (E1, RF-OBR-20)", async () => {
    const { repositorio, aplicacao } = await cenario();
    const resultado = await aplicacao.alterarSituacao(
      gestor,
      "OBR-1",
      "Cancelada",
      JUSTIFICATIVA,
      7,
    );
    expect(resultado.tipo).toBe("Conflito");
    expect(repositorio.estados.get("OBR-1")?.situacao).toBe("Em planejamento");
  });

  it("repassa a recusa da Obra sem gravar nada (A2)", async () => {
    const { repositorio, aplicacao } = await cenario();
    const resultado = await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", "curta", 0);
    expect(resultado.tipo).toBe("JustificativaCurta");
    expect(repositorio.historico).toEqual([]);
    expect(repositorio.estados.get("OBR-1")?.versao).toBe(0);
  });

  it("devolve FalhaAoGravar se o banco falhar", async () => {
    const { repositorio, aplicacao } = await cenario();
    repositorio.salvar = async () => {
      throw new Error("banco indisponível");
    };
    const resultado = await aplicacao.alterarSituacao(
      gestor,
      "OBR-1",
      "Cancelada",
      JUSTIFICATIVA,
      0,
    );
    expect(resultado.tipo).toBe("FalhaAoGravar");
  });
});
