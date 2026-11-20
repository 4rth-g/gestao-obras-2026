import { contarDiasUteis, instanteISOValido } from "./calendario.ts";
import type { ContextoValidacaoPlano, LinhaBase, PlanoExecucao, ProblemaPlano } from "./tipos.ts";
import { validarPlano } from "./validar-plano.ts";

export type ResultadoLinhaBase =
  | { tipo: "Aprovada"; linhaBase: LinhaBase }
  | { tipo: "PlanoInvalido"; problemas: readonly ProblemaPlano[] };

function copiarPlanoImutavel(plano: PlanoExecucao): PlanoExecucao {
  // Os itens têm somente valores primitivos: cópia de cada item remove todas as referências compartilhadas.
  return Object.freeze({
    codigoObra: plano.codigoObra,
    etapas: Object.freeze(plano.etapas.map((item) => Object.freeze({ ...item }))),
    atividades: Object.freeze(plano.atividades.map((item) => Object.freeze({ ...item }))),
    dependencias: Object.freeze(plano.dependencias.map((item) => Object.freeze({ ...item }))),
    marcos: Object.freeze(plano.marcos.map((item) => Object.freeze({ ...item }))),
  });
}

/** RF-PEX-17 a 21. O sequencial é fornecido pelo repositório sob transação, nunca por contagem na tela. */
export function criarLinhaBase(
  plano: PlanoExecucao,
  contexto: ContextoValidacaoPlano,
  dados: Readonly<{ id: string; numero: number; nome: string; autorId: string; instante: string }>,
): ResultadoLinhaBase {
  const problemas = [...validarPlano(plano, contexto)];
  const erro = (campo: string, mensagem: string) => {
    problemas.push({ codigo: "LINHA_BASE_INVALIDA", entidade: "Plano", campo, mensagem });
  };
  if (plano.etapas.length === 0 || !plano.atividades.some((atividade) => !atividade.cancelada)) {
    erro("plano", "Aprovar exige ao menos uma Etapa e uma Atividade não cancelada.");
  }
  if (!dados.id.trim()) erro("id", "Identificador obrigatório.");
  if (!Number.isSafeInteger(dados.numero) || dados.numero < 1) {
    erro("numero", "Número deve ser inteiro positivo.");
  }
  const nome = dados.nome.trim();
  if (nome.length < 3 || nome.length > 80) erro("nome", "Nome deve ter de 3 a 80 caracteres.");
  if (!dados.autorId.trim() || !instanteISOValido(dados.instante)) {
    erro("autoria", "Autor e instante válido são obrigatórios.");
  }
  if (problemas.length > 0) return { tipo: "PlanoInvalido", problemas };
  return {
    tipo: "Aprovada",
    linhaBase: Object.freeze({ ...dados, nome, plano: copiarPlanoImutavel(plano) }),
  };
}

export type DiferencaLinhaBase = Readonly<{
  entidade: "Etapa" | "Atividade" | "Dependência" | "Marco";
  itemId: string;
  alteracao: "Adicionado" | "Removido" | "Alterado";
  campos: readonly string[];
}>;

type ItemComparavel = Readonly<{ id: string }>;

function compararItens<T extends ItemComparavel>(
  entidade: DiferencaLinhaBase["entidade"],
  anteriores: readonly T[],
  atuais: readonly T[],
  campos: readonly (keyof T)[],
): DiferencaLinhaBase[] {
  const antes = new Map(anteriores.map((item) => [item.id, item]));
  const depois = new Map(atuais.map((item) => [item.id, item]));
  const diferencas: DiferencaLinhaBase[] = [];
  for (const item of anteriores) {
    const atual = depois.get(item.id);
    if (!atual) {
      diferencas.push({ entidade, itemId: item.id, alteracao: "Removido", campos: [] });
      continue;
    }
    const alterados = campos.filter((campo) => item[campo] !== atual[campo]).map(String);
    if (alterados.length > 0) {
      diferencas.push({ entidade, itemId: item.id, alteracao: "Alterado", campos: alterados });
    }
  }
  for (const item of atuais) {
    if (!antes.has(item.id)) {
      diferencas.push({ entidade, itemId: item.id, alteracao: "Adicionado", campos: [] });
    }
  }
  return diferencas;
}

/** RF-PEX-22: compara planejamento/escopo; progresso e datas reais não são mudanças de escopo. */
export function compararLinhaBase(
  linhaBase: LinhaBase,
  vigente: PlanoExecucao,
): readonly DiferencaLinhaBase[] {
  const anterior = linhaBase.plano;
  if (anterior.codigoObra !== vigente.codigoObra) {
    throw new Error("Os planos pertencem a Obras diferentes.");
  }
  const comDuracao = (plano: PlanoExecucao) =>
    plano.atividades.map((atividade) => ({
      ...atividade,
      duracaoDiasUteis: contarDiasUteis(atividade.inicioPlanejado, atividade.terminoPlanejado),
    }));
  return [
    ...compararItens("Etapa", anterior.etapas, vigente.etapas, [
      "nome",
      "descricao",
      "ordem",
      "peso",
      "inicioPlanejado",
      "terminoPlanejado",
    ]),
    ...compararItens("Atividade", comDuracao(anterior), comDuracao(vigente), [
      "nome",
      "descricao",
      "etapaId",
      "peso",
      "prioridade",
      "responsavelId",
      "inicioPlanejado",
      "terminoPlanejado",
      "duracaoDiasUteis",
      "cancelada",
      "motivoCancelamento",
    ]),
    ...compararItens("Dependência", anterior.dependencias, vigente.dependencias, [
      "predecessoraId",
      "sucessoraId",
      "tipo",
      "defasagem",
    ]),
    ...compararItens("Marco", anterior.marcos, vigente.marcos, [
      "nome",
      "descricao",
      "data",
      "natureza",
      "etapaId",
      "atividadeId",
      "cancelado",
    ]),
  ];
}
