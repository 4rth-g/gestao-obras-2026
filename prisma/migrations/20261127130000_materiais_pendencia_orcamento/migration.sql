-- CreateTable
CREATE TABLE "pendencia_apropriacao_orcamento" (
    "id" UUID NOT NULL,
    "movimentacao_id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "material_id" UUID NOT NULL,
    "atividade_id" UUID NOT NULL,
    "quantidade" DECIMAL(18,4) NOT NULL,
    "situacao" VARCHAR(30) NOT NULL DEFAULT 'Pendente',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "ultimo_erro" VARCHAR(500),
    "registrada_em" TIMESTAMPTZ NOT NULL,
    "criada_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processada_em" TIMESTAMPTZ,

    CONSTRAINT "pendencia_apropriacao_orcamento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pendencia_apropriacao_orcamento_movimentacao_id_key" ON "pendencia_apropriacao_orcamento"("movimentacao_id");

-- CreateIndex
CREATE INDEX "pendencia_apropriacao_orcamento_obra_codigo_situacao_idx" ON "pendencia_apropriacao_orcamento"("obra_codigo", "situacao");

-- AddForeignKey
ALTER TABLE "pendencia_apropriacao_orcamento" ADD CONSTRAINT "pendencia_apropriacao_orcamento_movimentacao_id_fkey" FOREIGN KEY ("movimentacao_id") REFERENCES "movimentacao_material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pendencia_apropriacao_orcamento" ADD CONSTRAINT "pendencia_apropriacao_orcamento_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;