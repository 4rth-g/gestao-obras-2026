import { z } from "zod";
import { cnpjValido, cpfValido, somenteDigitos } from "./documento.ts";
import { PAPEIS_OBRA } from "./papel-obra.ts";
import { SITUACOES_OBRA, type SituacaoObra } from "./situacao-obra.ts";

// Tabela C.3 da ERS em código (versão reduzida para o exemplo inicial).
// O tipo sai do schema: uma fonte só para tela, servidor e testes.

export const TIPOS_OBRA = [
  "residencial",
  "comercial",
  "industrial",
  "infraestrutura",
  "reforma",
] as const;
export type TipoObra = (typeof TIPOS_OBRA)[number];

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

/** Campo opcional deixado em branco é gravado sem valor, e não como texto vazio. */
const semValorSeVazio = (texto: string) => texto || undefined;

/** Dados gerais da obra (UC-OBR-01 e UC-OBR-04). */
const camposObra = z.object({
  nome: z
    .string("Obrigatório")
    .trim()
    .min(3, "Mínimo de 3 caracteres")
    .max(120, "Máximo de 120 caracteres"),
  tipo: z.enum(TIPOS_OBRA, "Escolha um tipo"),
  cidade: z.string("Obrigatório").trim().min(1, "Obrigatório").max(60, "Máximo de 60 caracteres"),
  uf: z.enum(UFS, "Escolha a UF"),
  inicioPrevisto: z.iso.date("Data inválida"),
  terminoPrevisto: z.iso.date("Data inválida"),
  descricao: z
    .string()
    .trim()
    .max(2000, "Máximo de 2.000 caracteres")
    .transform(semValorSeVazio)
    .optional(),
});

const datasEmOrdem = (dados: { inicioPrevisto: string; terminoPrevisto: string }) =>
  dados.terminoPrevisto >= dados.inicioPrevisto;
const mensagemDatas = {
  message: "O término deve ser igual ou posterior ao início",
  path: ["terminoPrevisto"],
};

export const esquemaObra = camposObra.refine(datasEmOrdem, mensagemDatas);
export type DadosObra = z.infer<typeof esquemaObra>;

/** Endereço da obra (tabela de campos da ERS; RF-OBR-01, 03). Cidade e UF vêm dos dados gerais. */
const camposEndereco = {
  logradouro: z
    .string("Obrigatório")
    .trim()
    .min(1, "Obrigatório")
    .max(120, "Máximo de 120 caracteres"),
  numero: z
    .string("Obrigatório")
    .trim()
    .min(1, "Obrigatório (ou S/N)")
    .max(10, "Máximo de 10 caracteres"),
  complemento: z
    .string()
    .trim()
    .max(60, "Máximo de 60 caracteres")
    .transform(semValorSeVazio)
    .optional(),
  bairro: z.string("Obrigatório").trim().min(1, "Obrigatório").max(60, "Máximo de 60 caracteres"),
  cep: z
    .string("Obrigatório")
    .transform(somenteDigitos)
    .refine((cep) => cep.length === 8, "CEP com 8 dígitos"),
};

/** Cadastro da obra (UC-OBR-01): dados gerais, endereço e proprietário obrigatórios. */
export const esquemaCadastroObra = camposObra
  .extend({
    ...camposEndereco,
    proprietarioId: z
      .string("Busque o proprietário pelo documento")
      .min(1, "Busque o proprietário pelo documento"),
  })
  .refine(datasEmOrdem, mensagemDatas);
export type DadosCadastroObra = z.infer<typeof esquemaCadastroObra>;
export type EnderecoObra = Pick<
  DadosCadastroObra,
  "logradouro" | "numero" | "complemento" | "bairro" | "cep"
>;

export const TIPOS_PESSOA = ["Física", "Jurídica"] as const;

/** Proprietário (tabela de campos da ERS; RF-OBR-08): CPF para Física, CNPJ para Jurídica. */
export const esquemaProprietario = z
  .object({
    tipoPessoa: z.enum(TIPOS_PESSOA, "Escolha o tipo de pessoa"),
    nome: z
      .string("Obrigatório")
      .trim()
      .min(3, "Mínimo de 3 caracteres")
      .max(150, "Máximo de 150 caracteres"),
    documento: z.string("Obrigatório").transform(somenteDigitos),
  })
  .refine(
    (dados) =>
      dados.tipoPessoa === "Física" ? cpfValido(dados.documento) : cnpjValido(dados.documento),
    { message: "CPF ou CNPJ inválido para o tipo de pessoa", path: ["documento"] },
  );
export type DadosProprietario = z.infer<typeof esquemaProprietario>;
export type Proprietario = DadosProprietario & { id: string };

/** Conselhos de classe do Profissional técnico (glossário da ERS). */
export const CONSELHOS = ["CREA", "CAU"] as const;

/** Campos do Profissional técnico (tabela de campos da ERS; RF-OBR-10). */
export const esquemaProfissionalTecnico = z.object({
  nome: z
    .string("Obrigatório")
    .trim()
    .min(3, "Mínimo de 3 caracteres")
    .max(150, "Máximo de 150 caracteres"),
  conselho: z.enum(CONSELHOS, "Escolha o conselho"),
  uf: z.enum(UFS, "Escolha a UF"),
  registro: z.string("Obrigatório").trim().min(1, "Obrigatório").max(20, "Máximo de 20 caracteres"),
});
export type DadosProfissionalTecnico = z.infer<typeof esquemaProfissionalTecnico>;
export type ProfissionalTecnico = DadosProfissionalTecnico & { id: string };

export type ResumoObra = DadosObra & {
  readonly codigo: string;
  readonly situacao: SituacaoObra;
  readonly gestorId: string | null;
};

/** Panorama da obra (T-OBR-3, RF-OBR-38): dados gerais, situação e datas previstas e reais. */
export type PanoramaObra = ResumoObra & {
  readonly tecnicoId: string | null;
  readonly tecnicoNome: string | null;
  readonly endereco: EnderecoObra | null; // obras antigas não têm endereço
  // O documento só vai a quem pode consultá-lo (tabela de permissões da ERS).
  readonly proprietario: (Omit<Proprietario, "documento"> & { documento?: string }) | null;
  readonly inicioReal: string | null;
  readonly terminoReal: string | null;
  readonly versao: number;
};

/** Corpo da alteração de situação (UC-OBR-05); a versão é a que a tela leu (RF-OBR-20). */
export const esquemaAlterarSituacao = z.object({
  destino: z.enum(SITUACOES_OBRA, "Escolha a nova situação"),
  justificativa: z.string().optional(),
  versao: z.number().int(),
});
export type DadosAlterarSituacao = z.infer<typeof esquemaAlterarSituacao>;

/** Corpos das operações de vínculos (UC-OBR-06); a versão é a que a tela leu (RF-OBR-20). */
export const esquemaVincular = z.object({
  usuarioId: z.string().min(1, "Escolha o usuário"),
  papel: z.enum(PAPEIS_OBRA, "Escolha o papel"),
  versao: z.number().int(),
});
export const esquemaVersao = z.object({ versao: z.number().int() });
/** Responsável técnico da obra (UC-OBR-04): null retira o atual. */
export const esquemaResponsavelTecnico = esquemaVersao.extend({
  profissionalId: z.string().min(1).nullable(),
});
export const esquemaDesignarGestor = esquemaVersao.extend({
  usuarioId: z.string().min(1, "Escolha o gestor"),
});
