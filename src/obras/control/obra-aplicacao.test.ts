import { describe, expect, it } from "@jest/globals";
import type { PerfilAcesso, UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { DadosCadastroObra } from "../entity/esquema-obra.ts";
import type { UsuarioDiretorio } from "./diretorio-usuarios.ts";
import { ObraAplicacao } from "./obra-aplicacao.ts";
import { diretorioEmMemoria, repositorioObrasEmMemoria } from "./repositorio-obras-em-memoria.ts";

const HOJE = "2027-03-15";
const JUSTIFICATIVA = "Falta de verba do proprietário";

function usuario(id: string, perfil: PerfilAcesso): UsuarioAutenticado {
  return { id, nome: id, email: null, perfis: [perfil] };
}
const gestor = usuario("GESTOR-1", "gestor");

/** Usuários do diretório (Keycloak simulado). */
const USUARIOS: UsuarioDiretorio[] = [
  { id: "GESTOR-1", nome: "Gabriel Gestor", ativo: true, perfis: ["gestor"] },
  { id: "GESTOR-2", nome: "Gina Gestora", ativo: true, perfis: ["gestor"] },
  { id: "PADRAO-1", nome: "Paula Padrão", ativo: true, perfis: ["padrao"] },
  { id: "INATIVO-1", nome: "Ivo Inativo", ativo: false, perfis: ["padrao"] },
  ...["ADMIN-1", "OUTRO-1", "TECNICO-1", "CLIENTE-1", "INTEGRANTE-1", "ATOR-1"].map((id) => ({
    id,
    nome: id,
    ativo: true,
    perfis: [],
  })),
];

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
      logradouro: "Rua A",
      numero: "10",
      bairro: "Centro",
      cep: "49000000",
      proprietarioId: "00000000-0000-4000-8000-000000000001",
    },
    gestor.id,
  );
  return {
    repositorio,
    aplicacao: new ObraAplicacao(repositorio, diretorioEmMemoria(USUARIOS), () => HOJE),
  };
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
    expect(repositorio.historico.map((registro) => registro.operacao)).toEqual([
      "Cadastro da obra",
      "Alteração de situação", // RF-OBR-40
    ]);
    expect(repositorio.historico.at(-1)).toMatchObject({
      autorId: gestor.id,
      atributos: { anterior: "Em planejamento", nova: "Cancelada", justificativa: JUSTIFICATIVA },
    });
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
    expect(repositorio.historico).toHaveLength(1); // só o cadastro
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
    expect(repositorio.historico).toHaveLength(1); // só o cadastro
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

describe("ObraAplicacao.consultarPanorama (UC-OBR-03)", () => {
  it("devolve dados gerais, situação e datas para quem tem vínculo (RF-OBR-38)", async () => {
    const { aplicacao } = await cenario();
    const panorama = await aplicacao.consultarPanorama(gestor, "OBR-1");
    expect(panorama).toMatchObject({
      codigo: "OBR-1",
      nome: "Residencial Jardim Rosa",
      situacao: "Em planejamento",
      inicioPrevisto: "2027-01-10",
      inicioReal: null,
      transicoes: ["Em execução", "Cancelada"],
      podeConsultarHistorico: true,
    });
    expect(panorama?.indicadores).toHaveLength(7);
  });

  it("não revela a obra a quem não tem vínculo", async () => {
    const { aplicacao } = await cenario();
    expect(
      await aplicacao.consultarPanorama(usuario("OUTRO-1", "gestor"), "OBR-1"),
    ).toBeUndefined();
  });

  it("Cliente vê só Cronograma, Custos e Controle operacional, sem alterar nem ver o histórico", async () => {
    const { repositorio, aplicacao } = await cenario();
    const cliente = usuario("CLIENTE-1", "padrao");
    repositorio.vinculos.push({ codigo: "OBR-1", usuarioId: cliente.id, papel: "Cliente" });
    const panorama = await aplicacao.consultarPanorama(cliente, "OBR-1");
    expect(panorama?.indicadores.map((indicador) => indicador.categoria)).toEqual([
      "Cronograma",
      "Custos",
      "Controle operacional",
    ]);
    expect(panorama).toMatchObject({ transicoes: [], podeConsultarHistorico: false });
  });
});

describe("ObraAplicacao.consultarHistorico (T-OBR-6)", () => {
  it("lista do mais recente para o mais antigo (RF-OBR-42)", async () => {
    const { aplicacao } = await cenario();
    await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", JUSTIFICATIVA, 0);
    const resultado = await aplicacao.consultarHistorico(gestor, "OBR-1");
    expect(
      resultado.tipo === "Historico" && resultado.registros.map((registro) => registro.operacao),
    ).toEqual(["Alteração de situação", "Cadastro da obra"]);
  });

  it("recusa a quem não tem permissão de consultar o histórico", async () => {
    const { repositorio, aplicacao } = await cenario();
    const integrante = usuario("INTEGRANTE-1", "padrao");
    repositorio.vinculos.push({
      codigo: "OBR-1",
      usuarioId: integrante.id,
      papel: "Integrante da equipe",
    });
    expect((await aplicacao.consultarHistorico(integrante, "OBR-1")).tipo).toBe("SemPermissao");
  });
});

describe("ObraAplicacao: vínculos (UC-OBR-06)", () => {
  it("vincula usuário ativo e grava no histórico (RF-OBR-29, RF-OBR-40)", async () => {
    const { repositorio, aplicacao } = await cenario();
    expect(await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 0)).toEqual({
      tipo: "VinculosAlterados",
    });
    expect(await repositorio.papeisDoUsuario("OBR-1", "PADRAO-1")).toEqual(["Cliente"]);
    expect(repositorio.historico.at(-1)).toMatchObject({
      operacao: "Vinculação",
      atributos: { usuario: "PADRAO-1", papel: "Cliente" },
    });
  });

  it("permite mais de um papel, mas recusa papel repetido (A3, RF-OBR-30)", async () => {
    const { aplicacao } = await cenario();
    await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 0);
    expect(
      (await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Integrante da equipe", 1)).tipo,
    ).toBe("VinculosAlterados");
    expect((await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 2)).tipo).toBe(
      "VinculoRepetido",
    );
  });

  it.each([
    ["conta inativa (RF-OBR-29)", "INATIVO-1", "Cliente", "UsuarioInativo"],
    [
      "Gestor da obra sem perfil Gestor (A4, RF-OBR-31)",
      "PADRAO-1",
      "Gestor da obra",
      "GestorSemPerfil",
    ],
    ["usuário inexistente", "NINGUEM", "Cliente", "UsuarioNaoEncontrado"],
  ] as const)("recusa vincular %s", async (_descricao, alvo, papel, esperado) => {
    const { aplicacao } = await cenario();
    expect((await aplicacao.vincular(gestor, "OBR-1", alvo, papel, 0)).tipo).toBe(esperado);
  });

  it("revoga um vínculo, mas não o de Gestor da obra do gestor responsável (A1, RF-OBR-33)", async () => {
    const { repositorio, aplicacao } = await cenario();
    await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 0);
    const vigentes = await repositorio.listarVinculos("OBR-1");
    const doGestor = vigentes.find((vinculo) => vinculo.usuarioId === gestor.id)!;
    const doCliente = vigentes.find((vinculo) => vinculo.usuarioId === "PADRAO-1")!;

    expect((await aplicacao.revogar(gestor, "OBR-1", doGestor.id, 1)).tipo).toBe(
      "RevogacaoDoGestorResponsavel",
    );
    expect((await aplicacao.revogar(gestor, "OBR-1", doCliente.id, 1)).tipo).toBe(
      "VinculosAlterados",
    );
    expect(await repositorio.papeisDoUsuario("OBR-1", "PADRAO-1")).toEqual([]);
  });

  it("designa outro Gestor da obra como gestor responsável (A2, RF-OBR-34)", async () => {
    const { repositorio, aplicacao } = await cenario();
    expect((await aplicacao.designarGestor(gestor, "OBR-1", "GESTOR-2", 0)).tipo).toBe(
      "GestorInvalido",
    );
    await aplicacao.vincular(gestor, "OBR-1", "GESTOR-2", "Gestor da obra", 0);
    expect((await aplicacao.designarGestor(gestor, "OBR-1", "GESTOR-2", 1)).tipo).toBe(
      "VinculosAlterados",
    );
    expect((await repositorio.obterPanorama("OBR-1"))?.gestorId).toBe("GESTOR-2");
    expect(repositorio.historico.at(-1)).toMatchObject({
      operacao: "Designação do gestor responsável",
      atributos: { gestorAnterior: gestor.id, gestorNovo: "GESTOR-2" },
    });
  });

  it("recusa sem permissão, em obra encerrada e com versão antiga", async () => {
    const { aplicacao } = await cenario();
    const padrao = usuario("PADRAO-1", "padrao");
    expect((await aplicacao.vincular(padrao, "OBR-1", "PADRAO-1", "Cliente", 0)).tipo).toBe(
      "SemPermissao",
    );
    expect((await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 5)).tipo).toBe(
      "Conflito",
    );
    await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", JUSTIFICATIVA, 0);
    expect((await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 1)).tipo).toBe(
      "ObraEncerrada",
    );
  });

  it("lista os vínculos com o nome e a situação da conta", async () => {
    const { aplicacao } = await cenario();
    expect(await aplicacao.consultarVinculos(gestor, "OBR-1")).toMatchObject({
      versao: 0,
      gestorId: gestor.id,
      vinculos: [
        { usuarioId: gestor.id, papel: "Gestor da obra", nome: "Gabriel Gestor", ativo: true },
      ],
    });
  });
});

describe("ObraAplicacao.listar (UC-OBR-02)", () => {
  it("traz o nome do gestor responsável, vindo do diretório (RF-OBR-13)", async () => {
    const { aplicacao } = await cenario();
    expect(await aplicacao.listar(usuario("ADMIN-1", "administrador"))).toMatchObject([
      { codigo: "OBR-1", gestorId: gestor.id, gestorNome: "Gabriel Gestor" },
    ]);
  });
});

describe("ObraAplicacao.definirResponsavelTecnico (UC-OBR-04)", () => {
  const tecnico = { nome: "Paulo Lima", conselho: "CREA", uf: "SE", registro: "123456" } as const;

  it("associa o técnico, grava só a referência no histórico e libera Em execução (RF-OBR-09, 41, 22)", async () => {
    const { repositorio, aplicacao } = await cenario();
    const id = (await repositorio.cadastrarProfissional(tecnico))!;
    expect(await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", id, 0)).toEqual({
      tipo: "DadosAlterados",
    });
    expect(repositorio.historico.at(-1)).toMatchObject({
      operacao: "Alteração de dados gerais",
      atributos: { campo: "Responsável técnico", valorAnterior: null, valorNovo: id },
    });
    expect(
      (await aplicacao.alterarSituacao(gestor, "OBR-1", "Em execução", undefined, 1)).tipo,
    ).toBe("Transicionada");
  });

  it("não retira o técnico de obra Em execução, só substitui (RF-OBR-18)", async () => {
    const { repositorio, aplicacao } = await cenario();
    const id = (await repositorio.cadastrarProfissional(tecnico))!;
    const outro = (await repositorio.cadastrarProfissional({ ...tecnico, registro: "999" }))!;
    await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", id, 0);
    await aplicacao.alterarSituacao(gestor, "OBR-1", "Em execução", undefined, 1);
    expect((await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", null, 2)).tipo).toBe(
      "RetiradaNaoPermitida",
    );
    expect((await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", outro, 2)).tipo).toBe(
      "DadosAlterados",
    );
  });

  it("recusa profissional inexistente, obra encerrada e quem não pode alterar", async () => {
    const { repositorio, aplicacao } = await cenario();
    const id = (await repositorio.cadastrarProfissional(tecnico))!;
    expect((await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", "NINGUEM", 0)).tipo).toBe(
      "ProfissionalNaoEncontrado",
    );
    const padrao = usuario("PADRAO-1", "padrao");
    expect((await aplicacao.definirResponsavelTecnico(padrao, "OBR-1", id, 0)).tipo).toBe(
      "SemPermissao",
    );
    await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", JUSTIFICATIVA, 0);
    expect((await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", id, 1)).tipo).toBe(
      "ObraEncerrada",
    );
  });
});

describe("ObraAplicacao.buscarUsuarios (UC-OBR-06)", () => {
  it("busca só para quem mantém os vínculos da obra (login não substitui vínculo)", async () => {
    const { aplicacao } = await cenario();
    expect(await aplicacao.buscarUsuarios(gestor, "OBR-1", "Paula")).toMatchObject([
      { nome: "Paula Padrão" },
    ]);
    const outroGestor = usuario("GESTOR-2", "gestor"); // perfil Gestor, mas sem vínculo na obra
    expect(await aplicacao.buscarUsuarios(outroGestor, "OBR-1", "Paula")).toEqual([]);
  });
});

describe("Proprietário no panorama (UC-OBR-03, tabela de permissões)", () => {
  it.each([
    ["Gestor da obra", true],
    ["Cliente", true],
    ["Integrante da equipe", false],
    ["Responsável técnico", false],
  ] as const)("documento visível para %s: %s", async (papel, visivel) => {
    const { repositorio, aplicacao } = await cenario();
    await repositorio.cadastrarProprietario({
      tipoPessoa: "Física",
      nome: "Maria Dona",
      documento: "52998224725",
    });
    const ator = usuario("ATOR-1", papel === "Gestor da obra" ? "gestor" : "padrao");
    repositorio.vinculos.push({ codigo: "OBR-1", usuarioId: ator.id, papel });
    const panorama = await aplicacao.consultarPanorama(ator, "OBR-1");
    expect(panorama?.proprietario?.nome).toBe("Maria Dona");
    expect(panorama?.proprietario?.documento !== undefined).toBe(visivel);
    expect(panorama?.endereco).toMatchObject({ logradouro: "Rua A", cep: "49000000" });
  });
});

describe("RF-OBR-35: conta desativada não opera, mesmo com token ainda válido", () => {
  /** Cenário com o gestor desativado no diretório depois de autenticado. */
  async function cenarioGestorDesativado() {
    const { repositorio } = await cenario();
    const desativados = USUARIOS.map((encontrado) =>
      encontrado.id === gestor.id ? { ...encontrado, ativo: false } : encontrado,
    );
    return {
      repositorio,
      aplicacao: new ObraAplicacao(repositorio, diretorioEmMemoria(desativados)),
    };
  }

  it("recusa vincular, alterar situação e trocar o técnico", async () => {
    const { repositorio, aplicacao } = await cenarioGestorDesativado();
    const tecnico = (await repositorio.cadastrarProfissional({
      nome: "Paulo Lima",
      conselho: "CREA",
      uf: "SE",
      registro: "1",
    }))!;
    expect((await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 0)).tipo).toBe(
      "SemPermissao",
    );
    expect(
      (await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", JUSTIFICATIVA, 0)).tipo,
    ).toBe("SemPermissao");
    expect((await aplicacao.definirResponsavelTecnico(gestor, "OBR-1", tecnico, 0)).tipo).toBe(
      "SemPermissao",
    );
    expect(repositorio.historico).toHaveLength(1); // só o cadastro
  });

  it("não lista nem mostra a obra", async () => {
    const { aplicacao } = await cenarioGestorDesativado();
    expect(await aplicacao.listar(gestor)).toEqual([]);
    expect(await aplicacao.consultarPanorama(gestor, "OBR-1")).toBeUndefined();
  });

  it("com o diretório fora do ar, recusa escrita e mantém a consulta", async () => {
    const { repositorio } = await cenario();
    const foraDoAr = {
      buscar: async () => [],
      obter: async () => {
        throw new Error("Keycloak indisponível");
      },
    };
    const aplicacao = new ObraAplicacao(repositorio, foraDoAr);
    expect((await aplicacao.vincular(gestor, "OBR-1", "PADRAO-1", "Cliente", 0)).tipo).toBe(
      "FalhaAoGravar",
    );
    expect(
      (await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", JUSTIFICATIVA, 0)).tipo,
    ).toBe("FalhaAoGravar");
    expect((await aplicacao.consultarPanorama(gestor, "OBR-1"))?.codigo).toBe("OBR-1");
  });
});

describe("ObraAplicacao.alterarDadosGerais (UC-OBR-04)", () => {
  /** Cenário com o proprietário 00000000-0000-4000-8000-000000000001 cadastrado e os dados atuais da obra OBR-1. */
  async function cenarioDadosGerais() {
    const { repositorio, aplicacao } = await cenario();
    await repositorio.cadastrarProprietario({
      tipoPessoa: "Física",
      nome: "Maria Dona",
      documento: "52998224725",
    });
    const dados: DadosCadastroObra = {
      nome: "Residencial Jardim Rosa",
      tipo: "residencial",
      cidade: "Aracaju",
      uf: "SE",
      inicioPrevisto: "2027-01-10",
      terminoPrevisto: "2027-12-20",
      logradouro: "Rua A",
      numero: "10",
      bairro: "Centro",
      cep: "49000000",
      proprietarioId: "00000000-0000-4000-8000-000000000001",
    };
    return { repositorio, aplicacao, dados };
  }

  it("grava uma linha de histórico por campo alterado (RF-OBR-17, 40)", async () => {
    const { repositorio, aplicacao, dados } = await cenarioDadosGerais();
    const novos = { ...dados, nome: "Residencial Jardim Rosa II", cep: "49000-100" };
    expect(await aplicacao.alterarDadosGerais(gestor, "OBR-1", novos, 0)).toEqual({
      tipo: "DadosAlterados",
    });
    expect(repositorio.historico.slice(1).map((registro) => registro.atributos)).toEqual([
      {
        campo: "Nome",
        valorAnterior: "Residencial Jardim Rosa",
        valorNovo: "Residencial Jardim Rosa II",
      },
      { campo: "CEP", valorAnterior: "49000000", valorNovo: "49000100" },
    ]);
    expect(repositorio.estados.get("OBR-1")?.versao).toBe(1);
  });

  it("troca o proprietário guardando só a referência (RF-OBR-41)", async () => {
    const { repositorio, aplicacao, dados } = await cenarioDadosGerais();
    await repositorio.cadastrarProprietario({
      tipoPessoa: "Jurídica",
      nome: "Construtora X",
      documento: "11222333000181",
    });
    await aplicacao.alterarDadosGerais(
      gestor,
      "OBR-1",
      { ...dados, proprietarioId: "00000000-0000-4000-8000-000000000002" },
      0,
    );
    expect(repositorio.historico.at(-1)?.atributos).toEqual({
      campo: "Proprietário",
      valorAnterior: "00000000-0000-4000-8000-000000000001",
      valorNovo: "00000000-0000-4000-8000-000000000002",
    });
  });

  it("campo opcional em branco não conta como alteração", async () => {
    const { repositorio, aplicacao, dados } = await cenarioDadosGerais();
    const doFormulario = { ...dados, descricao: "", complemento: "  " }; // a tela envia texto vazio
    expect((await aplicacao.alterarDadosGerais(gestor, "OBR-1", doFormulario, 0)).tipo).toBe(
      "SemAlteracao",
    );
    expect(repositorio.historico).toHaveLength(1);
  });

  it("não grava nada se nenhum campo mudou", async () => {
    const { repositorio, aplicacao, dados } = await cenarioDadosGerais();
    expect((await aplicacao.alterarDadosGerais(gestor, "OBR-1", dados, 0)).tipo).toBe(
      "SemAlteracao",
    );
    expect(repositorio.historico).toHaveLength(1);
  });

  it("recusa nome de outra obra não encerrada, sem diferenciar maiúsculas e acentos (RF-OBR-04)", async () => {
    const { repositorio, aplicacao, dados } = await cenarioDadosGerais();
    await repositorio.cadastrar({ ...dados, nome: "Edifício Sol" }, gestor.id);
    const resultado = await aplicacao.alterarDadosGerais(
      gestor,
      "OBR-1",
      { ...dados, nome: "EDIFICIO  sol" },
      0,
    );
    expect(resultado.tipo).toBe("NomeEmUso");
  });

  it("recusa campo inválido, obra encerrada, versão antiga e quem não pode alterar (RF-OBR-03, 26, 20)", async () => {
    const { aplicacao, dados } = await cenarioDadosGerais();
    expect(
      (await aplicacao.alterarDadosGerais(gestor, "OBR-1", { ...dados, cep: "123" }, 0)).tipo,
    ).toBe("CamposInvalidos");
    expect((await aplicacao.alterarDadosGerais(gestor, "OBR-1", dados, 7)).tipo).toBe("Conflito");
    expect(
      (await aplicacao.alterarDadosGerais(usuario("PADRAO-1", "padrao"), "OBR-1", dados, 0)).tipo,
    ).toBe("SemPermissao");
    await aplicacao.alterarSituacao(gestor, "OBR-1", "Cancelada", JUSTIFICATIVA, 0);
    expect((await aplicacao.alterarDadosGerais(gestor, "OBR-1", dados, 1)).tipo).toBe(
      "ObraEncerrada",
    );
  });
});
