import { z } from "zod";

// Variáveis de ambiente lidas do .env (ver .env.example). Falha cedo se faltar alguma.
const esquemaAmbiente = z.object({
  PORTA_API: z.coerce.number().int().default(3000),
  DATABASE_URL: z.url(),
  S3_ENDPOINT: z.url(),
  S3_REGIAO: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
});

export type Ambiente = z.infer<typeof esquemaAmbiente>;

export function lerAmbiente(variaveis: NodeJS.ProcessEnv = process.env): Ambiente {
  const r = esquemaAmbiente.safeParse(variaveis);
  if (!r.success) {
    throw new Error(
      `Configuração inválida. Copie .env.example para .env.\n${z.prettifyError(r.error)}`,
    );
  }
  return r.data;
}
