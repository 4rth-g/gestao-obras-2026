import { it, expect } from "@jest/globals";
import { apresentarHistorico } from "./apresentar-historico.ts";
const registro = {
  id: crypto.randomUUID(),
  autorId: crypto.randomUUID(),
  instante: "2026-11-20T18:00:00Z",
  acao: "Etapa cadastrada",
};
it("apresenta cadastro antigo plano e preserva a identidade histórica", () => {
  const r = apresentarHistorico({
    ...registro,
    dados: { id: "item-antigo", codigo: "PEX-ETA-001", nome: "Nome original", peso: 1, versao: 1 },
  });
  expect(r.alvo).toBe("Nome original");
  expect(r.campos).toContainEqual({
    nome: "Nome",
    antes: "Sem valor neste registro",
    depois: "Nome original",
  });
  expect(r.dadosNaoApresentados).toBe(false);
  expect(r.campos.some((c) => c.nome === "versao")).toBe(false);
});
it("mostra somente alterações, incluindo limpeza de campo e valores booleanos", () => {
  const r = apresentarHistorico({
    ...registro,
    acao: "Atividade cancelada",
    dados: {
      antes: { nome: "Atividade", descricao: "Descrição antiga", cancelada: false, peso: 1 },
      depois: { nome: "Atividade", descricao: null, cancelada: true, peso: 1 },
    },
  });
  expect(r.campos).toEqual([
    { nome: "Descrição", antes: "Descrição antiga", depois: "Não informado" },
    { nome: "Cancelada", antes: "Não", depois: "Sim" },
  ]);
});
it("exclusão conserva os campos anteriores sem reconstruir o item atual", () => {
  const r = apresentarHistorico({
    ...registro,
    acao: "Etapa excluída",
    dados: { antes: { id: "item-removido", nome: "Etapa removida", peso: 3 } },
  });
  expect(r.alvo).toBe("Etapa removida");
  expect(r.campos).toContainEqual({ nome: "Peso", antes: "3", depois: "Sem valor neste registro" });
});
it("normaliza o registro de progresso para exibir anterior e novo na mesma linha", () => {
  const dados = {
    antes: { progresso: 0, inicioReal: null, versao: 1 },
    depois: {
      id: "medicao",
      atividadeId: "atividade",
      progressoAnterior: 0,
      novoProgresso: 33.33,
      dataReferencia: "2027-01-04",
      inicioReal: "2027-01-04",
      origem: "Controle Operacional da Obra",
      versaoAtividade: 2,
    },
  };
  const copia = JSON.stringify(dados);
  const r = apresentarHistorico({ ...registro, acao: "Progresso atualizado", dados });
  expect(r.campos).toContainEqual({ nome: "Progresso (%)", antes: "0", depois: "33.33" });
  expect(r.alvo).toBe("atividade");
  expect(r.campos.some((c) => c.nome === "Novo progresso (%)")).toBe(false);
  expect(JSON.stringify(dados)).toBe(copia);
});
it.each([
  null,
  [],
  "registro legado",
  { depois: { nome: "Registro conhecido", campoLegado: { segredo: "não deve sair" } } },
])("formato legado não derruba a consulta nem expõe objetos técnicos: %s", (dados) => {
  const r = apresentarHistorico({ ...registro, dados });
  expect(r.dadosNaoApresentados).toBe(true);
  expect(JSON.stringify(r)).not.toContain("segredo");
});
it("impedimento traduz seu tipo e conserva a referência da origem", () => {
  const r = apresentarHistorico({
    ...registro,
    acao: "Impedimento recebido de Controle",
    dados: {
      depois: {
        tipo: "MedicaoReprovada",
        chaveOrigem: "MED-001",
        descricao: "Reprovada",
        inicio: "2027-01-04",
        termino: "2027-01-05",
      },
    },
  });
  expect(r.campos).toContainEqual({
    nome: "Tipo",
    antes: "Sem valor neste registro",
    depois: "Medição reprovada",
  });
  expect(r.campos).toContainEqual({
    nome: "Referência na origem",
    antes: "Sem valor neste registro",
    depois: "MED-001",
  });
});
it("linha de base apresenta nome e número do cabeçalho gravado", () => {
  const r = apresentarHistorico({
    ...registro,
    acao: "Linha de base aprovada",
    dados: { depois: { id: "base", numero: 2, nome: "Plano revisado" } },
  });
  expect(r.campos).toContainEqual({
    nome: "Número da linha de base",
    antes: "Sem valor neste registro",
    depois: "2",
  });
});

it("não traduz um nome histórico que coincida com o código de um tipo", () => {
  const r = apresentarHistorico({ ...registro, dados: { nome: "MedicaoReprovada" } });
  expect(r.campos).toContainEqual({
    nome: "Nome",
    antes: "Sem valor neste registro",
    depois: "MedicaoReprovada",
  });
});
