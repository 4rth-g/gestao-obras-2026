// Cria o bucket de evidências no S3 local (pnpm s3:setup). Pode rodar várias vezes.
import { CreateBucketCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { conectarArmazenamento } from "./armazenamento.ts";
import { lerAmbiente } from "./config.ts";

const ambiente = lerAmbiente();
const s3 = conectarArmazenamento(ambiente);

try {
  await s3.send(new HeadBucketCommand({ Bucket: ambiente.S3_BUCKET }));
  console.log(`Bucket "${ambiente.S3_BUCKET}" já existe.`);
} catch {
  await s3.send(new CreateBucketCommand({ Bucket: ambiente.S3_BUCKET }));
  console.log(`Bucket "${ambiente.S3_BUCKET}" criado.`);
}
