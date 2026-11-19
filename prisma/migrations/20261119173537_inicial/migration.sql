-- CreateTable
CREATE TABLE "obra" (
    "codigo" VARCHAR(20) NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "cidade" VARCHAR(120) NOT NULL,
    "uf" CHAR(2) NOT NULL,
    "inicio_previsto" DATE NOT NULL,
    "termino_previsto" DATE NOT NULL,
    "descricao" TEXT,
    "criada_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "obra_pkey" PRIMARY KEY ("codigo")
);
