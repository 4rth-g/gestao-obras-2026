import type { RegistroHistoricoApresentado } from "./esquema-historico.ts";
export type RegistroHistoricoBruto = {
  id: string;
  autorId: string;
  instante: string;
  acao: string;
  dados: unknown;
};
const rotulos: Record<string, string> = {
  codigo: "Código",
  nome: "Nome",
  descricao: "Descrição",
  ordem: "Ordem",
  peso: "Peso",
  inicioPlanejado: "Início planejado",
  terminoPlanejado: "Término planejado",
  etapaId: "Etapa (identificador)",
  prioridade: "Prioridade",
  responsavelId: "Responsável (identificador)",
  progresso: "Progresso (%)",
  progressoAnterior: "Progresso anterior (%)",
  novoProgresso: "Novo progresso (%)",
  dataReferencia: "Data de referência",
  inicioReal: "Início real",
  terminoReal: "Término real",
  inicioRealAnterior: "Início real anterior",
  terminoRealAnterior: "Término real anterior",
  justificativa: "Justificativa",
  motivoCancelamento: "Justificativa de cancelamento",
  cancelada: "Cancelada",
  cancelado: "Cancelado",
  predecessoraId: "Predecessora (identificador)",
  sucessoraId: "Sucessora (identificador)",
  tipo: "Tipo",
  defasagem: "Defasagem (dias úteis)",
  data: "Data",
  natureza: "Natureza",
  atividadeId: "Atividade (identificador)",
  numero: "Número da linha de base",
  origem: "Origem",
  chaveOrigem: "Referência na origem",
  inicio: "Início do impedimento",
  termino: "Término do impedimento",
};
const metadados = new Set([
  "id",
  "versao",
  "versaoAtividade",
  "obra",
  "codigoObra",
  "autorId",
  "instante",
]);
function objeto(v: unknown): Record<string, unknown> | undefined {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
}
function exibir(v: unknown, presente: boolean, campo: string): string {
  if (!presente) return "Sem valor neste registro";
  if (v === null || v === undefined) return "Não informado";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "string")
    return v === ""
      ? "Texto vazio"
      : campo === "tipo" && v === "OcorrenciaPrazo"
        ? "Ocorrência com impacto em prazo"
        : campo === "tipo" && v === "MedicaoReprovada"
          ? "Medição reprovada"
          : v;
  if (typeof v === "number") return String(v);
  return "Formato não apresentado";
}
/** Apresenta somente dados registrados na ocasião; não consulta o estado vigente para reconstruir o passado. */
export function apresentarHistorico(r: RegistroHistoricoBruto): RegistroHistoricoApresentado {
  const dados = objeto(r.dados);
  const possuiEstados =
    !!dados && (Object.hasOwn(dados, "antes") || Object.hasOwn(dados, "depois"));
  let antes = possuiEstados ? objeto(dados?.antes) : undefined;
  let depois = possuiEstados ? objeto(dados?.depois) : dados;
  let incompleto =
    !dados ||
    (possuiEstados &&
      ((dados.antes !== undefined && !antes) || (dados.depois !== undefined && !depois)));
  const progresso =
    r.acao === "Progresso atualizado" && depois && Object.hasOwn(depois, "novoProgresso");
  if (progresso && depois) {
    if (antes && Object.hasOwn(antes, "progresso")) antes = { ...antes };
    else if (Object.hasOwn(depois, "progressoAnterior"))
      antes = { ...antes, progresso: depois.progressoAnterior };
    depois = { ...depois, progresso: depois.novoProgresso };
  }
  if (
    possuiEstados &&
    dados &&
    Object.keys(dados).some((c) => c !== "antes" && c !== "depois" && !metadados.has(c))
  )
    incompleto = true;
  const campos: RegistroHistoricoApresentado["campos"] = [];
  const chaves = new Set([...Object.keys(antes ?? {}), ...Object.keys(depois ?? {})]);
  for (const campo of chaves) {
    if (
      metadados.has(campo) ||
      (progresso && (campo === "progressoAnterior" || campo === "novoProgresso"))
    )
      continue;
    const nome = Object.hasOwn(rotulos, campo) ? rotulos[campo] : undefined;
    if (!nome) {
      incompleto = true;
      continue;
    }
    const va = antes?.[campo],
      vd = depois?.[campo];
    const temAntes = !!antes && Object.hasOwn(antes, campo),
      temDepois = !!depois && Object.hasOwn(depois, campo);
    if (temAntes === temDepois && va === vd) continue;
    if ((va !== null && typeof va === "object") || (vd !== null && typeof vd === "object"))
      incompleto = true;
    campos.push({ nome, antes: exibir(va, temAntes, campo), depois: exibir(vd, temDepois, campo) });
  }
  const referencia = depois ?? antes;
  const identificador = referencia?.atividadeId ?? referencia?.id;
  const nome = referencia?.nome ?? referencia?.codigo;
  const alvo =
    typeof nome === "string"
      ? nome
      : typeof identificador === "string"
        ? identificador
        : "Identificação não registrada";
  return {
    id: r.id,
    autorId: r.autorId,
    instante: r.instante,
    acao: r.acao,
    alvo,
    campos,
    dadosNaoApresentados: incompleto,
  };
}
