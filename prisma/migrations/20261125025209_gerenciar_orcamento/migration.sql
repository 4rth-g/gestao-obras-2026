-- CreateTable
CREATE TABLE "orcamento" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "codigo_base" VARCHAR(24) NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orcamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "versao_orcamento" (
    "id" UUID NOT NULL,
    "orcamento_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "situacao" VARCHAR(20) NOT NULL,
    "justificativa" TEXT,
    "autor_id" UUID NOT NULL,
    "vigente" BOOLEAN NOT NULL DEFAULT true,
    "criada_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "versao_orcamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "previsao" (
    "id" UUID NOT NULL,
    "versao_id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "categoria" VARCHAR(30) NOT NULL,
    "etapa_id" UUID,
    "atividade_id" UUID,
    "valor" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "previsao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sequencia_orcamento" (
    "ano" INTEGER NOT NULL,
    "ultimo" INTEGER NOT NULL,

    CONSTRAINT "sequencia_orcamento_pkey" PRIMARY KEY ("ano")
);

-- CreateIndex
CREATE UNIQUE INDEX "orcamento_obra_codigo_key" ON "orcamento"("obra_codigo");

-- CreateIndex
CREATE UNIQUE INDEX "orcamento_codigo_base_key" ON "orcamento"("codigo_base");

-- CreateIndex
CREATE INDEX "versao_orcamento_orcamento_id_vigente_idx" ON "versao_orcamento"("orcamento_id", "vigente");

-- CreateIndex
CREATE UNIQUE INDEX "versao_orcamento_orcamento_id_numero_key" ON "versao_orcamento"("orcamento_id", "numero");

-- CreateIndex
CREATE INDEX "previsao_versao_id_idx" ON "previsao"("versao_id");

-- CreateIndex
CREATE INDEX "previsao_obra_codigo_etapa_id_idx" ON "previsao"("obra_codigo", "etapa_id");

-- CreateIndex
CREATE INDEX "previsao_obra_codigo_atividade_id_idx" ON "previsao"("obra_codigo", "atividade_id");

-- AddForeignKey
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "versao_orcamento" ADD CONSTRAINT "versao_orcamento_orcamento_id_fkey" FOREIGN KEY ("orcamento_id") REFERENCES "orcamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "previsao" ADD CONSTRAINT "previsao_versao_id_fkey" FOREIGN KEY ("versao_id") REFERENCES "versao_orcamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "previsao" ADD CONSTRAINT "previsao_obra_codigo_etapa_id_fkey" FOREIGN KEY ("obra_codigo", "etapa_id") REFERENCES "etapa"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "previsao" ADD CONSTRAINT "previsao_obra_codigo_atividade_id_fkey" FOREIGN KEY ("obra_codigo", "atividade_id") REFERENCES "atividade"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
