import { S3Client } from "@aws-sdk/client-s3";
import type { Ambiente } from "./config.ts";

/** Cliente do armazenamento de evidências compatível com S3 (RP-03). */
export function conectarArmazenamento(ambiente: Ambiente): S3Client {
  return new S3Client({
    endpoint: ambiente.S3_ENDPOINT,
    region: ambiente.S3_REGIAO,
    forcePathStyle: true,
    credentials: { accessKeyId: ambiente.S3_ACCESS_KEY, secretAccessKey: ambiente.S3_SECRET_KEY },
  });
}
