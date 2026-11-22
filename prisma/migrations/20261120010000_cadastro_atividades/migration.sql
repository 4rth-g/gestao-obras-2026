-- Migration manual: aplicar somente após as duas migrations existentes.
CREATE UNIQUE INDEX "etapa_obra_codigo_id_key" ON "etapa"("obra_codigo", "id");
CREATE TABLE "atividade" (
 "id" UUID NOT NULL PRIMARY KEY,
 "obra_codigo" VARCHAR(20) NOT NULL,
 "etapa_id" UUID NOT NULL,
 "codigo" VARCHAR(30) NOT NULL,
 "nome" VARCHAR(160) NOT NULL CHECK (length(trim(nome)) BETWEEN 3 AND 160),
 "descricao" VARCHAR(2000),
 "inicio_planejado" DATE NOT NULL,
 "termino_planejado" DATE NOT NULL,
 "peso" DECIMAL(12,4) NOT NULL CHECK (peso > 0),
 "prioridade" VARCHAR(10) NOT NULL CHECK (prioridade IN ('Baixa','Normal','Alta','Crítica')),
 "responsavel_id" UUID NOT NULL,
 "progresso" DECIMAL(5,2) NOT NULL DEFAULT 0 CHECK (progresso BETWEEN 0 AND 100),
 "inicio_real" DATE,
 "termino_real" DATE,
 "cancelada" BOOLEAN NOT NULL DEFAULT false,
 "motivo_cancelamento" VARCHAR(500),
 CONSTRAINT "atividade_datas_check" CHECK (termino_planejado >= inicio_planejado),
 CONSTRAINT "atividade_etapa_fkey" FOREIGN KEY (obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "atividade_obra_codigo_codigo_key" ON atividade(obra_codigo,codigo);
CREATE INDEX "atividade_obra_codigo_etapa_id_idx" ON atividade(obra_codigo,etapa_id);
CREATE TABLE sequencia_atividade (
 obra_codigo VARCHAR(20) NOT NULL PRIMARY KEY,
 ultimo INTEGER NOT NULL CHECK (ultimo > 0),
 CONSTRAINT "sequencia_atividade_obra_codigo_fkey" FOREIGN KEY (obra_codigo) REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE
);
