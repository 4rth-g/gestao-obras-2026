import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { lerAmbiente } from "./config.ts";

/** Armazenamento de evidências compatível com S3 (RP-03). Cria o bucket ao iniciar, se faltar. */
@Injectable()
export class ArmazenamentoService implements OnModuleInit {
  private readonly ambiente = lerAmbiente();
  private readonly registro = new Logger(ArmazenamentoService.name);

  readonly cliente = new S3Client({
    endpoint: this.ambiente.S3_ENDPOINT,
    region: this.ambiente.S3_REGIAO,
    forcePathStyle: true,
    credentials: {
      accessKeyId: this.ambiente.S3_ACCESS_KEY,
      secretAccessKey: this.ambiente.S3_SECRET_KEY,
    },
  });

  readonly bucket = this.ambiente.S3_BUCKET;

  async onModuleInit(): Promise<void> {
    try {
      await this.cliente.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.cliente.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.registro.log(`Bucket "${this.bucket}" criado.`);
    }
  }
}
