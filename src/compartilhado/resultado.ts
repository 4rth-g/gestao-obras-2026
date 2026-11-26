import type { z } from "zod";
import { paraErrosDeCampo, type ErrosDeCampo } from "./erros-de-campo.ts";

export function falha<T extends string>(tipo: T): { tipo: T } {
  return { tipo };
}

export function camposInvalidos(erro: z.ZodError): {
  tipo: "CamposInvalidos";
  erros: ErrosDeCampo;
} {
  return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(erro) };
}
