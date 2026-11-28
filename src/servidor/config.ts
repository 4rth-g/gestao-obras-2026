import { z } from "zod";

// Variáveis de ambiente lidas do .env (ver .env.example). Falha cedo se faltar alguma.
const esquemaAmbiente = z.object({
  PORTA_API: z.coerce.number().int().default(3000),
  DATABASE_URL: z.url(),
  EVIDENCIA_LIMITE_BYTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(50 * 1024 * 1024)
    .default(10 * 1024 * 1024),
  S3_ENDPOINT: z.url(),
  S3_REGIAO: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  OIDC_EMISSOR: z.url(),
  OIDC_AUDIENCIA: z.string().min(1),
  // Conta de serviço só de leitura (infra/keycloak): consulta de usuários para os vínculos de Obras.
  KEYCLOAK_CLIENTE_SERVIDOR: z.string().min(1).default("gestao-obras-servidor"),
  KEYCLOAK_SEGREDO_SERVIDOR: z.string().min(1).default("segredo-servidor-dev"),
});

export type Ambiente = z.infer<typeof esquemaAmbiente>;

let ambienteLido: Ambiente | undefined;

export function lerAmbiente(variaveis: NodeJS.ProcessEnv = process.env): Ambiente {
  if (ambienteLido && variaveis === process.env) return ambienteLido;
  const r = esquemaAmbiente.safeParse(variaveis);
  if (!r.success) {
    throw new Error(
      `Configuração inválida. Copie .env.example para .env.\n${z.prettifyError(r.error)}`,
    );
  }
  if (variaveis === process.env) ambienteLido = r.data;
  return r.data;
}
