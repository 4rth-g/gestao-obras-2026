import { Injectable } from "@nestjs/common";
import { PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { createHash, randomUUID } from "node:crypto";
import { ArmazenamentoService } from "../../servidor/armazenamento.service.ts";
import { lerAmbiente } from "../../servidor/config.ts";
import type { ArquivosEvidencia } from "../control/contratos-ocorrencia.ts";
@Injectable()
export class ArquivosEvidenciaS3 implements ArquivosEvidencia {
  constructor(private readonly armazenamento: ArmazenamentoService) {}
  get limite() {
    return lerAmbiente().EVIDENCIA_LIMITE_BYTES;
  }
  get bucket() {
    return this.armazenamento.bucket;
  }
  id() {
    return randomUUID();
  }
  hash(b: Uint8Array) {
    return createHash("sha256").update(b).digest("hex");
  }
  async gravar(Key: string, Body: Uint8Array, ContentType: string) {
    await this.armazenamento.cliente.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key,
        Body,
        ContentType,
        Metadata: { sha256: this.hash(Body) },
      }),
      { abortSignal: AbortSignal.timeout(15000) },
    );
  }
  async apagar(Key: string) {
    await this.armazenamento.cliente.send(new DeleteObjectCommand({ Bucket: this.bucket, Key }), {
      abortSignal: AbortSignal.timeout(15000),
    });
  }
  async ler(Key: string) {
    const r = await this.armazenamento.cliente.send(
      new GetObjectCommand({ Bucket: this.bucket, Key }),
      { abortSignal: AbortSignal.timeout(15000) },
    );
    if (!r.Body) throw new Error("Arquivo ausente");
    return r.Body.transformToByteArray();
  }
}
