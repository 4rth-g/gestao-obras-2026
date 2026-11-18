import type { z } from "zod";

/** Mensagem de erro por campo do formulário, no formato "endereco.cidade" → "Obrigatório". */
export type ErrosDeCampo = Record<string, string>;

/** Converte os erros do Zod no formato que as telas exibem ao lado de cada campo (fluxo A1). */
export function paraErrosDeCampo(erro: z.ZodError): ErrosDeCampo {
  const erros: ErrosDeCampo = {};
  for (const problema of erro.issues) {
    const campo = problema.path.join(".");
    erros[campo] ??= problema.message;
  }
  return erros;
}
