-- CreateTable
CREATE TABLE "historico_obra" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "autor_id" UUID NOT NULL,
    "instante" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operacao" VARCHAR(40) NOT NULL,
    "atributos" JSONB,

    CONSTRAINT "historico_obra_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "historico_obra_obra_codigo_instante_idx" ON "historico_obra"("obra_codigo", "instante");

-- AddForeignKey
ALTER TABLE "historico_obra" ADD CONSTRAINT "historico_obra_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;
