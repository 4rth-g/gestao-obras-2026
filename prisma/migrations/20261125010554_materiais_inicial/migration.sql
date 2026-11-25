-- CreateTable
CREATE TABLE "material" (
    "id" UUID NOT NULL,
    "codigo_interno" VARCHAR(30) NOT NULL,
    "descricao_padronizada" VARCHAR(100) NOT NULL,
    "descricao_normalizada" VARCHAR(100) NOT NULL,
    "unidade_estoque" VARCHAR(20) NOT NULL,
    "categoria" VARCHAR(60) NOT NULL,
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'Ativa',
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deposito" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deposito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deposito_material" (
    "deposito_id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "saldo_fisico" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "estoque_minimo" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "atualizado_em" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "deposito_material_pkey" PRIMARY KEY ("deposito_id","material_id")
);

-- CreateTable
CREATE TABLE "movimentacao_material" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "material_id" UUID NOT NULL,
    "deposito_origem_id" UUID NOT NULL,
    "deposito_destino_id" UUID,
    "quantidade" DECIMAL(14,3) NOT NULL,
    "atividade_id" UUID,
    "reserva_id" UUID,
    "responsavel_id" UUID NOT NULL,
    "confirmada_recebimento" BOOLEAN NOT NULL DEFAULT true,
    "confirmada_por_id" UUID,
    "confirmada_em" TIMESTAMPTZ,
    "observacao" VARCHAR(500),
    "registrada_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimentacao_material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reserva_material" (
    "id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "deposito_id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "atividade_id" UUID NOT NULL,
    "quantidade_reservada" DECIMAL(14,3) NOT NULL,
    "quantidade_atendida" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "validade" DATE NOT NULL,
    "situacao" VARCHAR(30) NOT NULL DEFAULT 'Ativa',
    "responsavel_id" UUID NOT NULL,
    "criada_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reserva_material_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "material_codigo_interno_key" ON "material"("codigo_interno");

-- CreateIndex
CREATE UNIQUE INDEX "material_descricao_normalizada_unidade_estoque_key" ON "material"("descricao_normalizada", "unidade_estoque");

-- CreateIndex
CREATE INDEX "deposito_obra_codigo_idx" ON "deposito"("obra_codigo");

-- CreateIndex
CREATE UNIQUE INDEX "deposito_obra_codigo_nome_key" ON "deposito"("obra_codigo", "nome");

-- CreateIndex
CREATE INDEX "movimentacao_material_obra_codigo_registrada_em_idx" ON "movimentacao_material"("obra_codigo", "registrada_em");

-- CreateIndex
CREATE INDEX "movimentacao_material_deposito_origem_id_material_id_idx" ON "movimentacao_material"("deposito_origem_id", "material_id");

-- CreateIndex
CREATE INDEX "reserva_material_deposito_id_material_id_situacao_idx" ON "reserva_material"("deposito_id", "material_id", "situacao");

-- AddForeignKey
ALTER TABLE "deposito" ADD CONSTRAINT "deposito_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposito_material" ADD CONSTRAINT "deposito_material_deposito_id_fkey" FOREIGN KEY ("deposito_id") REFERENCES "deposito"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposito_material" ADD CONSTRAINT "deposito_material_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_material" ADD CONSTRAINT "movimentacao_material_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_material" ADD CONSTRAINT "movimentacao_material_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_material" ADD CONSTRAINT "movimentacao_material_deposito_origem_id_fkey" FOREIGN KEY ("deposito_origem_id") REFERENCES "deposito"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacao_material" ADD CONSTRAINT "movimentacao_material_deposito_destino_id_fkey" FOREIGN KEY ("deposito_destino_id") REFERENCES "deposito"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_material" ADD CONSTRAINT "reserva_material_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_material" ADD CONSTRAINT "reserva_material_deposito_id_fkey" FOREIGN KEY ("deposito_id") REFERENCES "deposito"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reserva_material" ADD CONSTRAINT "reserva_material_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
