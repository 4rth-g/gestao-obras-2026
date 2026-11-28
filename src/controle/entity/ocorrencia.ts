import { z } from "zod";
export const CATEGORIAS_OCORRENCIA = [
  "Climática",
  "Mão de obra",
  "Materiais",
  "Equipamentos",
  "Técnico/Projeto",
  "Terreno/Fundação",
  "Regulatório/Legal",
  "Segurança",
  "Financeira",
  "Vizinhança",
  "Ambiental",
] as const;
export const GRAVIDADES = ["Baixa", "Média", "Alta", "Crítica"] as const;
export const SITUACOES_OCORRENCIA = ["Aberta", "Em análise", "Resolvida", "Fechada"] as const;
export const esquemaOcorrencia = z
  .strictObject({
    chaveComando: z.uuid(),
    etapaId: z.uuid().optional(),
    atividadeId: z.uuid().optional(),
    corrigeId: z.uuid().optional(),
    categoria: z.enum(CATEGORIAS_OCORRENCIA),
    gravidade: z.enum(GRAVIDADES),
    descricao: z.string().trim().min(1).max(2000),
    impactoDias: z.number().int().min(0).max(2147483647),
    impactoCentavos: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    indisponibilidadePessoal: z.boolean(),
  })
  .refine((d) => !(d.etapaId && d.atividadeId), {
    path: ["etapaId"],
    message: "Selecione Etapa ou Atividade.",
  })
  .refine((d) => !d.indisponibilidadePessoal || !!d.atividadeId, {
    path: ["atividadeId"],
    message: "Mão de obra indisponível exige Atividade.",
  });
export const esquemaSituacaoOcorrencia = z.strictObject({
  versao: z.number().int().min(1).max(2147483646),
  situacao: z.enum(SITUACOES_OCORRENCIA),
});
export type DadosOcorrencia = z.infer<typeof esquemaOcorrencia>;
export type Ocorrencia = DadosOcorrencia & {
  id: string;
  codigo: string;
  obra: string;
  autorId: string;
  registradaEm: string;
  dataReferencia: string;
  situacao: (typeof SITUACOES_OCORRENCIA)[number];
  versao: number;
  impressao: string;
};
export type HistoricoOcorrencia = {
  id: string;
  ocorrenciaId: string;
  versao: number;
  situacao: string;
  autorId: string;
  instante: string;
};
export type EvidenciaOcorrencia = {
  id: string;
  ocorrenciaId: string;
  chaveComando: string;
  repositorio: string;
  chave: string;
  tipo: "Foto" | "Documento";
  mime: string;
  tamanho: number;
  hash: string;
  autorId: string;
  registradaEm: string;
};
export function proximaSituacao(atual: Ocorrencia["situacao"], destino: Ocorrencia["situacao"]) {
  return SITUACOES_OCORRENCIA.indexOf(destino) === SITUACOES_OCORRENCIA.indexOf(atual) + 1;
}
