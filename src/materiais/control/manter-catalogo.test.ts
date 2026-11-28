import { describe, expect, test } from "@jest/globals";
import {
  manterMaterial,
  manterOpcaoCatalogo,
  type RepositorioCatalogoMaterial,
  type ConsultaIdentidadeAtual,
} from "./manter-catalogo.ts";
import { normalizarDescricaoMaterial, type MaterialCatalogo } from "../entity/catalogo-material.ts";
const id = "11111111-1111-4111-8111-111111111111",
  u = { id, nome: "Gestor", email: null, perfis: ["gestor" as const] };
const entrada = () => ({
  descricaoPadronizada: "Cimento Portland",
  unidadeEstoque: "kg",
  categoria: "Insumos",
});
function preparar() {
  let materiais: MaterialCatalogo[] = [];
  let usados = false;
  const atuais = { ativo: true, perfis: ["gestor" as const] };
  const identidade: ConsultaIdentidadeAtual = { consultar: async () => atuais };
  const unidades = ["kg", "un"],
    categorias = ["Insumos"];
  const repo: RepositorioCatalogoMaterial = {
    transacionar: async (f) => {
      const antes = structuredClone(materiais);
      try {
        return await f();
      } catch (e) {
        materiais = antes;
        throw e;
      }
    },
    listar: async () => materiais,
    opcoes: async () => ({ unidades, categorias }),
    registrarOpcao: async (tipo, valor) => {
      (tipo === "Unidade" ? unidades : categorias).push(valor);
    },
    buscar: async (chave) => materiais.find((m) => m.id === chave),
    utilizado: async () => usados,
    existe: async (nome, unidade, ignorar) =>
      materiais.some(
        (m) =>
          m.id !== ignorar &&
          normalizarDescricaoMaterial(m.descricaoPadronizada) === nome &&
          m.unidadeEstoque === unidade,
      ),
    historico: async () => [],
    gravar: async (_autor, d, original) => {
      const m = {
        ...d,
        id: original?.id ?? id,
        codigoInterno: original?.codigoInterno ?? "MAT-2026-000001",
        versao: (original?.versao ?? 0) + 1,
      };
      materiais = original ? materiais.map((a) => (a.id === m.id ? m : a)) : [...materiais, m];
      return m;
    },
  };
  return {
    repo,
    identidade,
    atuais,
    materiais: () => materiais,
    usar: () => {
      usados = true;
    },
  };
}
describe("UC-MAT-07", () => {
  test("cadastra código gerado e rejeita descrição normalizada duplicada na mesma unidade", async () => {
    const t = preparar();
    expect((await manterMaterial(t.repo, t.identidade, u, entrada())).tipo).toBe("Sucesso");
    expect(
      (
        await manterMaterial(t.repo, t.identidade, u, {
          ...entrada(),
          descricaoPadronizada: "  CÍMENTO   PORTLAND ",
        })
      ).tipo,
    ).toBe("MaterialDuplicado");
    expect(t.materiais()).toHaveLength(1);
  });
  test("descrição igual em outra unidade é permitida", async () => {
    const t = preparar();
    await manterMaterial(t.repo, t.identidade, u, entrada());
    expect(
      (await manterMaterial(t.repo, t.identidade, u, { ...entrada(), unidadeEstoque: "un" })).tipo,
    ).toBe("Sucesso");
  });
  test("somente opções da organização são aceitas", async () => {
    const t = preparar();
    expect(
      (await manterMaterial(t.repo, t.identidade, u, { ...entrada(), categoria: "Inexistente" }))
        .tipo,
    ).toBe("OpcaoInvalida");
    expect(
      (await manterOpcaoCatalogo(t.repo, t.identidade, u, "Categoria", { valor: "Estruturais" }))
        .tipo,
    ).toBe("Sucesso");
    expect(
      (await manterMaterial(t.repo, t.identidade, u, { ...entrada(), categoria: "Estruturais" }))
        .tipo,
    ).toBe("Sucesso");
  });
  test("alteração exige versão lida, preserva código e permite inativar", async () => {
    const t = preparar();
    await manterMaterial(t.repo, t.identidade, u, entrada());
    expect(
      (
        await manterMaterial(
          t.repo,
          t.identidade,
          u,
          { ...entrada(), versao: 2, situacao: "Inativa" },
          id,
        )
      ).tipo,
    ).toBe("Conflito");
    expect(
      (
        await manterMaterial(
          t.repo,
          t.identidade,
          u,
          { ...entrada(), versao: 1, situacao: "Inativa" },
          id,
        )
      ).tipo,
    ).toBe("Sucesso");
    expect(t.materiais()[0]).toMatchObject({
      codigoInterno: "MAT-2026-000001",
      situacao: "Inativa",
      versao: 2,
    });
  });
  test("unidade não muda depois de uso no estoque ou em pedido", async () => {
    const t = preparar();
    await manterMaterial(t.repo, t.identidade, u, entrada());
    t.usar();
    expect(
      (
        await manterMaterial(
          t.repo,
          t.identidade,
          u,
          { ...entrada(), versao: 1, situacao: "Ativa", unidadeEstoque: "un" },
          id,
          { materialEmPedido: async () => false },
        )
      ).tipo,
    ).toBe("UnidadeEmUso");
    const p = preparar();
    await manterMaterial(p.repo, p.identidade, u, entrada());
    expect(
      (
        await manterMaterial(
          p.repo,
          p.identidade,
          u,
          { ...entrada(), versao: 1, situacao: "Ativa", unidadeEstoque: "un" },
          id,
          { materialEmPedido: async () => true },
        )
      ).tipo,
    ).toBe("UnidadeEmUso");
  });
  test("conta desativada e perfil revogado na fonte oficial bloqueiam escrita", async () => {
    const t = preparar();
    t.atuais.ativo = false;
    expect((await manterMaterial(t.repo, t.identidade, u, entrada())).tipo).toBe("SemPermissao");
    t.atuais.ativo = true;
    t.atuais.perfis = [];
    expect((await manterMaterial(t.repo, t.identidade, u, entrada())).tipo).toBe("SemPermissao");
  });
  test("Padrão não pode cadastrar mesmo com fonte dizendo Gestor", async () => {
    const t = preparar();
    expect(
      (await manterMaterial(t.repo, t.identidade, { ...u, perfis: ["padrao"] }, entrada())).tipo,
    ).toBe("SemPermissao");
  });
  test("não aceita campos gerados, descrição curta ou unidade vazia", async () => {
    const t = preparar();
    for (const d of [
      { ...entrada(), codigoInterno: "forjado" },
      { ...entrada(), descricaoPadronizada: "ab" },
      { ...entrada(), unidadeEstoque: "" },
    ])
      expect((await manterMaterial(t.repo, t.identidade, u, d)).tipo).toBe("CamposInvalidos");
  });
});
