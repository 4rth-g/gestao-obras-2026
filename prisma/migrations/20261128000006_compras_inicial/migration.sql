-- CreateTable
CREATE TABLE "fornecedor" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(150) NOT NULL,
    "tipo_pessoa" VARCHAR(20) NOT NULL,
    "documento" VARCHAR(14) NOT NULL,
    "telefone" VARCHAR(30),
    "email" VARCHAR(254),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fornecedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedido" (
    "id" UUID NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "fornecedor_id" UUID NOT NULL,
    "deposito_id" UUID,
    "categoria" VARCHAR(30) NOT NULL,
    "situacao" VARCHAR(30) NOT NULL DEFAULT 'PENDENTE',
    "data_emissao" DATE NOT NULL,
    "prazo_entrega" DATE NOT NULL,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_pedido" (
    "id" UUID NOT NULL,
    "pedido_id" UUID NOT NULL,
    "material_id" UUID,
    "descricao_servico" VARCHAR(200),
    "quantidade" DECIMAL(14,4) NOT NULL,
    "preco_unitario_centavos" INTEGER NOT NULL,
    "quantidade_recebida" DECIMAL(14,4) NOT NULL DEFAULT 0,

    CONSTRAINT "item_pedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recebimento" (
    "id" UUID NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "pedido_id" UUID NOT NULL,
    "data" DATE NOT NULL,
    "chave_comando" UUID NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recebimento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_recebimento" (
    "id" UUID NOT NULL,
    "recebimento_id" UUID NOT NULL,
    "item_pedido_id" UUID NOT NULL,
    "quantidade" DECIMAL(14,4) NOT NULL,

    CONSTRAINT "item_recebimento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fornecedor_documento_key" ON "fornecedor"("documento");

-- CreateIndex
CREATE UNIQUE INDEX "pedido_codigo_key" ON "pedido"("codigo");

-- CreateIndex
CREATE INDEX "pedido_obra_codigo_situacao_idx" ON "pedido"("obra_codigo", "situacao");

-- CreateIndex
CREATE INDEX "pedido_fornecedor_id_idx" ON "pedido"("fornecedor_id");

-- CreateIndex
CREATE INDEX "item_pedido_pedido_id_idx" ON "item_pedido"("pedido_id");

-- CreateIndex
CREATE UNIQUE INDEX "recebimento_codigo_key" ON "recebimento"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "recebimento_chave_comando_key" ON "recebimento"("chave_comando");

-- CreateIndex
CREATE INDEX "recebimento_pedido_id_idx" ON "recebimento"("pedido_id");

-- CreateIndex
CREATE INDEX "item_recebimento_recebimento_id_idx" ON "item_recebimento"("recebimento_id");

-- CreateIndex
CREATE INDEX "item_recebimento_item_pedido_id_idx" ON "item_recebimento"("item_pedido_id");

-- AddForeignKey
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_fornecedor_id_fkey" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_pedido" ADD CONSTRAINT "item_pedido_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recebimento" ADD CONSTRAINT "recebimento_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_recebimento" ADD CONSTRAINT "item_recebimento_recebimento_id_fkey" FOREIGN KEY ("recebimento_id") REFERENCES "recebimento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_recebimento" ADD CONSTRAINT "item_recebimento_item_pedido_id_fkey" FOREIGN KEY ("item_pedido_id") REFERENCES "item_pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;