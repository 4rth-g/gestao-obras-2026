import { Injectable } from "@nestjs/common";
import type { MulterOptionsFactory } from "@nestjs/platform-express";
import { lerAmbiente } from "../../servidor/config.ts";
@Injectable()
export class OpcoesUploadEvidencia implements MulterOptionsFactory {
  createMulterOptions() {
    return { limits: { fileSize: lerAmbiente().EVIDENCIA_LIMITE_BYTES, files: 1, fields: 1 } };
  }
}
