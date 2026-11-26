-- AlterTable
ALTER TABLE "obra" ADD COLUMN     "bairro" VARCHAR(60),
ADD COLUMN     "cep" CHAR(8),
ADD COLUMN     "complemento" VARCHAR(60),
ADD COLUMN     "logradouro" VARCHAR(120),
ADD COLUMN     "numero" VARCHAR(10),
ADD COLUMN     "proprietario_id" UUID;

-- CreateTable
CREATE TABLE "proprietario" (
    "id" UUID NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proprietario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proprietario_identidade" (
    "proprietario_id" UUID NOT NULL,
    "tipo_pessoa" VARCHAR(8) NOT NULL,
    "nome" VARCHAR(150) NOT NULL,
    "documento" VARCHAR(14) NOT NULL,

    CONSTRAINT "proprietario_identidade_pkey" PRIMARY KEY ("proprietario_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proprietario_identidade_documento_key" ON "proprietario_identidade"("documento");

-- AddForeignKey
ALTER TABLE "obra" ADD CONSTRAINT "obra_proprietario_id_fkey" FOREIGN KEY ("proprietario_id") REFERENCES "proprietario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proprietario_identidade" ADD CONSTRAINT "proprietario_identidade_proprietario_id_fkey" FOREIGN KEY ("proprietario_id") REFERENCES "proprietario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
