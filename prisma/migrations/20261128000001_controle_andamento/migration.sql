CREATE TABLE "andamento_controle" (
 "id" UUID NOT NULL, "obra_codigo" VARCHAR(20) NOT NULL, "atividade_id" UUID NOT NULL,
 "autor_id" UUID NOT NULL, "chave_comando" UUID NOT NULL, "impressao" CHAR(64) NOT NULL,
 "progresso" DECIMAL(5,2) NOT NULL, "data_referencia" DATE NOT NULL, "termino_real" DATE,
 "justificativa" VARCHAR(500), "observacao" VARCHAR(2000), "registrado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "andamento_controle_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "andamento_controle_atividade_fkey" FOREIGN KEY ("obra_codigo", "atividade_id") REFERENCES "atividade"("obra_codigo", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "andamento_controle_chave_comando_key" ON "andamento_controle"("chave_comando");
CREATE INDEX "andamento_controle_obra_codigo_atividade_id_idx" ON "andamento_controle"("obra_codigo", "atividade_id");
