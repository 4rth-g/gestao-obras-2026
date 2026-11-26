-- CreateTable
CREATE TABLE "profissional_tecnico" (
    "id" UUID NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profissional_tecnico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profissional_tecnico_identidade" (
    "profissional_id" UUID NOT NULL,
    "nome" VARCHAR(150) NOT NULL,
    "conselho" VARCHAR(4) NOT NULL,
    "uf" CHAR(2) NOT NULL,
    "registro" VARCHAR(20) NOT NULL,

    CONSTRAINT "profissional_tecnico_identidade_pkey" PRIMARY KEY ("profissional_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "profissional_tecnico_identidade_conselho_uf_registro_key" ON "profissional_tecnico_identidade"("conselho", "uf", "registro");

-- AddForeignKey
ALTER TABLE "obra" ADD CONSTRAINT "obra_tecnico_id_fkey" FOREIGN KEY ("tecnico_id") REFERENCES "profissional_tecnico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profissional_tecnico_identidade" ADD CONSTRAINT "profissional_tecnico_identidade_profissional_id_fkey" FOREIGN KEY ("profissional_id") REFERENCES "profissional_tecnico"("id") ON DELETE CASCADE ON UPDATE CASCADE;
