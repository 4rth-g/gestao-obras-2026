import { describe, expect, it } from "@jest/globals";
import type { PerfilAcesso, UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { PAPEIS_OBRA, type PapelObra } from "./papel-obra.ts";
import { ACOES_OBRA, pode, type AcaoObra } from "./permissoes-obra.ts";

function usuarioComPerfil(perfil: PerfilAcesso): UsuarioAutenticado {
  return { id: "USR-1", nome: "Usuário Teste", email: null, perfis: [perfil] };
}

const administrador = usuarioComPerfil("administrador");
const gestor = usuarioComPerfil("gestor");
const padrao = usuarioComPerfil("padrao");

/**
 * Tabela de permissões da ERS, escrita de novo aqui (e não importada) para que o teste
 * compare com a especificação. Colunas na ordem de PAPEIS_OBRA:
 * Gestor da obra | Resp. técnico | Resp. financeiro | Integrante da equipe | Cliente.
 */
const TABELA_ERS: Record<AcaoObra, readonly boolean[]> = {
  "Consultar obra": [true, true, true, true, true],
  "Consultar documento do proprietário": [true, false, false, false, true],
  "Consultar indicadores de cronograma, custos e controle": [true, true, true, true, true],
  "Consultar demais indicadores": [true, true, true, true, false],
  "Consultar histórico": [true, true, false, false, false],
  "Alterar dados e situação": [true, false, false, false, false],
  "Manter vínculos e designar gestor": [true, false, false, false, false],
};

const casosDaTabela = ACOES_OBRA.flatMap((acao) =>
  PAPEIS_OBRA.map(
    (papel, coluna) => [papel, acao, TABELA_ERS[acao][coluna]] as [PapelObra, AcaoObra, boolean],
  ),
);

describe("pode (RF-OBR-37): permissões por papel, conforme a ERS", () => {
  // Perfil gestor, para que o papel Gestor da obra valha (ver RF-OBR-36 abaixo).
  it.each(casosDaTabela)("papel %s, ação %s: %s", (papel, acao, esperado) => {
    expect(pode(gestor, acao, [papel])).toBe(esperado);
  });

  it.each(ACOES_OBRA)("sem vínculo na obra, não pode: %s", (acao) => {
    expect(pode(padrao, acao, [])).toBe(false);
  });

  it.each(ACOES_OBRA)("Administrador pode sem vínculo na obra: %s", (acao) => {
    expect(pode(administrador, acao, [])).toBe(true);
  });

  it.each<[AcaoObra, boolean]>([
    ["Consultar histórico", true], // pelo Responsável técnico
    ["Consultar documento do proprietário", true], // pelo Cliente
    ["Consultar demais indicadores", true], // pelo Responsável técnico
    ["Alterar dados e situação", false], // nenhum dos dois
  ])(
    "soma as permissões de mais de um papel (Resp. técnico + Cliente): %s → %s",
    (acao, esperado) => {
      expect(pode(padrao, acao, ["Responsável técnico", "Cliente"])).toBe(esperado);
    },
  );
});

describe("pode (RF-OBR-36): papel Gestor da obra exige perfil Gestor ou Administrador", () => {
  it.each<AcaoObra>(["Alterar dados e situação", "Manter vínculos e designar gestor"])(
    "perfil padrao com vínculo de Gestor da obra não pode: %s",
    (acao) => {
      expect(pode(padrao, acao, ["Gestor da obra"])).toBe(false);
    },
  );

  it("perfil gestor com vínculo de Gestor da obra pode alterar dados e situação", () => {
    expect(pode(gestor, "Alterar dados e situação", ["Gestor da obra"])).toBe(true);
  });

  it("perfil padrao mantém as permissões dos outros papéis que tiver", () => {
    expect(pode(padrao, "Consultar histórico", ["Gestor da obra", "Responsável técnico"])).toBe(
      true,
    );
  });
});
