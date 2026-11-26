-- CreateTable
CREATE TABLE "custo" (
    "id" UUID NOT NULL,
    "codigo" VARCHAR(24) NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "categoria" VARCHAR(30) NOT NULL,
    "etapa_id" UUID,
    "atividade_id" UUID,
    "data_fato" DATE NOT NULL,
    "origem" VARCHAR(10) NOT NULL,
    "chave" VARCHAR(160) NOT NULL,
    "situacao" VARCHAR(20) NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "pedido_referencia" VARCHAR(160),
    "estornado_id" UUID,
    "justificativa" TEXT,
    "autor_id" UUID NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apropriacao" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "custo_id" UUID NOT NULL,
    "etapa_id" UUID,
    "atividade_id" UUID NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "origem" VARCHAR(10) NOT NULL,
    "chave" VARCHAR(160) NOT NULL,
    "reversao_id" UUID,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "apropriacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerta_financeiro" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "etapa_id" UUID,
    "atividade_id" UUID,
    "origem" VARCHAR(10) NOT NULL,
    "chave" VARCHAR(160) NOT NULL,
    "estimativa" DECIMAL(18,2) NOT NULL,
    "mensagem" TEXT NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alerta_financeiro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sequencia_custo" (
    "ano" INTEGER NOT NULL,
    "ultimo" INTEGER NOT NULL,

    CONSTRAINT "sequencia_custo_pkey" PRIMARY KEY ("ano")
);

-- CreateIndex
CREATE UNIQUE INDEX "custo_codigo_key" ON "custo"("codigo");

-- CreateIndex
CREATE INDEX "custo_obra_codigo_data_fato_idx" ON "custo"("obra_codigo", "data_fato");

-- CreateIndex
CREATE INDEX "custo_obra_codigo_estornado_id_idx" ON "custo"("obra_codigo", "estornado_id");

-- CreateIndex
CREATE INDEX "custo_obra_codigo_pedido_referencia_idx" ON "custo"("obra_codigo", "pedido_referencia");

-- CreateIndex
CREATE UNIQUE INDEX "custo_origem_chave_key" ON "custo"("origem", "chave");

-- CreateIndex
CREATE INDEX "apropriacao_obra_codigo_atividade_id_idx" ON "apropriacao"("obra_codigo", "atividade_id");

-- CreateIndex
CREATE INDEX "apropriacao_custo_id_idx" ON "apropriacao"("custo_id");

-- CreateIndex
CREATE UNIQUE INDEX "apropriacao_origem_chave_key" ON "apropriacao"("origem", "chave");

-- CreateIndex
CREATE INDEX "alerta_financeiro_obra_codigo_criado_em_idx" ON "alerta_financeiro"("obra_codigo", "criado_em");

-- CreateIndex
CREATE UNIQUE INDEX "alerta_financeiro_origem_chave_key" ON "alerta_financeiro"("origem", "chave");

-- AddForeignKey
ALTER TABLE "custo" ADD CONSTRAINT "custo_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custo" ADD CONSTRAINT "custo_obra_codigo_etapa_id_fkey" FOREIGN KEY ("obra_codigo", "etapa_id") REFERENCES "etapa"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custo" ADD CONSTRAINT "custo_obra_codigo_atividade_id_fkey" FOREIGN KEY ("obra_codigo", "atividade_id") REFERENCES "atividade"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custo" ADD CONSTRAINT "custo_estornado_id_fkey" FOREIGN KEY ("estornado_id") REFERENCES "custo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apropriacao" ADD CONSTRAINT "apropriacao_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apropriacao" ADD CONSTRAINT "apropriacao_custo_id_fkey" FOREIGN KEY ("custo_id") REFERENCES "custo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apropriacao" ADD CONSTRAINT "apropriacao_obra_codigo_etapa_id_fkey" FOREIGN KEY ("obra_codigo", "etapa_id") REFERENCES "etapa"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apropriacao" ADD CONSTRAINT "apropriacao_obra_codigo_atividade_id_fkey" FOREIGN KEY ("obra_codigo", "atividade_id") REFERENCES "atividade"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apropriacao" ADD CONSTRAINT "apropriacao_reversao_id_fkey" FOREIGN KEY ("reversao_id") REFERENCES "apropriacao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerta_financeiro" ADD CONSTRAINT "alerta_financeiro_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerta_financeiro" ADD CONSTRAINT "alerta_financeiro_obra_codigo_etapa_id_fkey" FOREIGN KEY ("obra_codigo", "etapa_id") REFERENCES "etapa"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerta_financeiro" ADD CONSTRAINT "alerta_financeiro_obra_codigo_atividade_id_fkey" FOREIGN KEY ("obra_codigo", "atividade_id") REFERENCES "atividade"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integridade física de custos e estornos (P2 Seção 4 / UC-ORC-02)
ALTER TABLE "custo"
  ADD CONSTRAINT "custo_estorno_valor_justificativa_check"
  CHECK (
    ("estornado_id" IS NULL AND "valor" >= 0)
    OR (
      "estornado_id" IS NOT NULL
      AND "valor" < 0
      AND "justificativa" IS NOT NULL
      AND length(btrim("justificativa")) > 0
    )
  );

ALTER TABLE "custo"
  ADD CONSTRAINT "custo_situacao_check"
  CHECK ("situacao" IN ('Comprometido', 'Realizado'));

ALTER TABLE "alerta_financeiro"
  ADD CONSTRAINT "alerta_financeiro_estimativa_check"
  CHECK ("estimativa" >= 0);