
-- UC-FER-01 / RF-FER-01 e RF-FER-02
-- Estrutura de itens, sequencia de codigos e qualificacoes.

CREATE TYPE "TipoItem" AS ENUM ('ferramenta', 'equipamento');

CREATE TYPE "OrigemItem" AS ENUM ('proprio', 'locado');

CREATE TABLE "item_maquinario" (
  "id" UUID NOT NULL,
  "codigo" TEXT NOT NULL,
  "descricao" VARCHAR(100) NOT NULL,
  "categoria" TEXT NOT NULL,
  "tipo" "TipoItem" NOT NULL,
  "origem" "OrigemItem" NOT NULL,
  "identificacao" VARCHAR(80),
  "diaria" DECIMAL(18,2),
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "item_pedido_id" UUID,

  CONSTRAINT "item_maquinario_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "item_maquinario_codigo_key"
  ON "item_maquinario"("codigo");

CREATE UNIQUE INDEX "item_maquinario_identificacao_key"
  ON "item_maquinario"("identificacao");

CREATE TABLE "sequencia_codigo" (
  "tipo" VARCHAR(20) NOT NULL,
  "ano" INTEGER NOT NULL,
  "proximo_numero" INTEGER NOT NULL DEFAULT 1,

  CONSTRAINT "sequencia_codigo_pkey"
    PRIMARY KEY ("tipo", "ano")
);

CREATE TABLE "qualificacao_exigida_item" (
  "item_id" UUID NOT NULL,
  "qualificacao_id" VARCHAR(100) NOT NULL,

  CONSTRAINT "qualificacao_exigida_item_pkey"
    PRIMARY KEY ("item_id", "qualificacao_id")
);

ALTER TABLE "qualificacao_exigida_item"
  ADD CONSTRAINT "qualificacao_exigida_item_item_id_fkey"
  FOREIGN KEY ("item_id")
  REFERENCES "item_maquinario"("id")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
