-- Migration escrita e revisada manualmente; aplicar após a migration inicial.
ALTER TABLE "obra" ADD COLUMN "situacao" VARCHAR(30) NOT NULL DEFAULT 'Em planejamento';
ALTER TABLE "obra" ADD CONSTRAINT "obra_situacao_check" CHECK ("situacao" IN ('Em planejamento', 'Em execução', 'Paralisada', 'Concluída', 'Cancelada'));
CREATE TABLE "vinculo_obra" (
  "id" UUID NOT NULL,
  "obra_codigo" VARCHAR(20) NOT NULL,
  "usuario_id" UUID NOT NULL,
  "papel" VARCHAR(40) NOT NULL,
  "revogado_em" TIMESTAMPTZ,
  CONSTRAINT "vinculo_obra_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vinculo_obra_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vinculo_obra_papel_check" CHECK ("papel" IN ('Gestor da obra', 'Responsável técnico', 'Responsável financeiro', 'Integrante da equipe', 'Cliente'))
);
CREATE INDEX "vinculo_obra_obra_codigo_usuario_id_idx" ON "vinculo_obra"("obra_codigo", "usuario_id");
CREATE UNIQUE INDEX "vinculo_obra_ativo_unique" ON "vinculo_obra"("obra_codigo", "usuario_id", "papel") WHERE "revogado_em" IS NULL;
CREATE TABLE "etapa" (
  "id" UUID NOT NULL,
  "obra_codigo" VARCHAR(20) NOT NULL,
  "codigo" VARCHAR(30) NOT NULL,
  "nome" VARCHAR(120) NOT NULL,
  "nome_normalizado" VARCHAR(120) NOT NULL,
  "descricao" TEXT,
  "ordem" INTEGER NOT NULL,
  "peso" DECIMAL(12,4) NOT NULL,
  "inicio_planejado" DATE NOT NULL,
  "termino_planejado" DATE NOT NULL,
  CONSTRAINT "etapa_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "etapa_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "etapa_ordem_check" CHECK ("ordem" > 0),
  CONSTRAINT "etapa_peso_check" CHECK ("peso" > 0),
  CONSTRAINT "etapa_nome_check" CHECK (length(trim("nome")) BETWEEN 3 AND 120 AND length("nome_normalizado") > 0),
  CONSTRAINT "etapa_datas_check" CHECK ("termino_planejado" >= "inicio_planejado")
);
CREATE UNIQUE INDEX "etapa_obra_codigo_codigo_key" ON "etapa"("obra_codigo", "codigo");
CREATE UNIQUE INDEX "etapa_obra_codigo_nome_normalizado_key" ON "etapa"("obra_codigo", "nome_normalizado");
CREATE INDEX "etapa_obra_codigo_ordem_idx" ON "etapa"("obra_codigo", "ordem");
CREATE TABLE "sequencia_etapa" (
  "obra_codigo" VARCHAR(20) NOT NULL,
  "ultimo" INTEGER NOT NULL CHECK ("ultimo" > 0),
  CONSTRAINT "sequencia_etapa_pkey" PRIMARY KEY ("obra_codigo"),
  CONSTRAINT "sequencia_etapa_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "historico_plano" (
  "id" UUID NOT NULL,
  "obra_codigo" VARCHAR(20) NOT NULL,
  "autor_id" UUID NOT NULL,
  "instante" TIMESTAMPTZ NOT NULL,
  "acao" VARCHAR(80) NOT NULL,
  "dados" JSONB NOT NULL,
  CONSTRAINT "historico_plano_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "historico_plano_obra_codigo_fkey" FOREIGN KEY ("obra_codigo") REFERENCES "obra"("codigo") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "historico_plano_obra_codigo_instante_idx" ON "historico_plano"("obra_codigo", "instante");
CREATE FUNCTION impedir_alteracao_historico_plano() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'O histórico de planejamento permite somente inclusão.';
END;
$$;
CREATE TRIGGER "historico_plano_imutavel" BEFORE UPDATE OR DELETE ON "historico_plano" FOR EACH ROW EXECUTE FUNCTION impedir_alteracao_historico_plano();
CREATE TRIGGER "historico_plano_sem_truncate" BEFORE TRUNCATE ON "historico_plano" FOR EACH STATEMENT EXECUTE FUNCTION impedir_alteracao_historico_plano();
