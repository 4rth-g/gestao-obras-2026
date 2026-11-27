
-- UC-FER-02 a UC-FER-06 / RF-FER-03 a RF-FER-10.
-- P2 integrada, Anexo A.3: agenda, movimentacao, bloqueio e historico.
-- Aplicar apos a migration inicial do FER (item_maquinario e sequencia_codigo).
-- RNF-FER-01: a exclusao mutua por item e aplicada na transacao do repositorio.

BEGIN;

CREATE TYPE "TipoAgenda" AS ENUM ('reserva', 'alocacao');

CREATE TABLE "agenda_item" (
    "id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "item_id" UUID NOT NULL,
    "obra_codigo" VARCHAR(20) NOT NULL,
    "atividade_id" UUID NOT NULL,
    "inicio" TIMESTAMPTZ NOT NULL,
    "fim" TIMESTAMPTZ NOT NULL,
    "tipo" "TipoAgenda" NOT NULL,
    "substituida_em" TIMESTAMPTZ,
    "alocacao_substituta_id" UUID,
    "operador_id" UUID,
    "diaria_snapshot" DECIMAL(18,2),
    "concluida_em" TIMESTAMPTZ,
    "autor_id" UUID NOT NULL,
    "criada_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agenda_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "agenda_item_intervalo_check" CHECK ("fim" > "inicio"),
    CONSTRAINT "agenda_item_substituicao_check" CHECK (
        ("substituida_em" IS NULL) = ("alocacao_substituta_id" IS NULL)
        AND ("tipo" = 'reserva' OR "substituida_em" IS NULL)
        AND "alocacao_substituta_id" IS DISTINCT FROM "id"
    ),
    CONSTRAINT "agenda_item_dados_alocacao_check" CHECK (
        "tipo" = 'alocacao' OR (
            "operador_id" IS NULL
            AND "diaria_snapshot" IS NULL
            AND "concluida_em" IS NULL
        )
    ),
    CONSTRAINT "agenda_item_diaria_check" CHECK ("diaria_snapshot" >= 0)
);

CREATE UNIQUE INDEX "agenda_item_codigo_key"
    ON "agenda_item"("codigo");

CREATE UNIQUE INDEX "agenda_item_alocacao_substituta_id_key"
    ON "agenda_item"("alocacao_substituta_id");

CREATE INDEX "agenda_item_item_id_tipo_inicio_fim_idx"
    ON "agenda_item"("item_id", "tipo", "inicio", "fim");

CREATE INDEX "agenda_item_obra_codigo_atividade_id_idx"
    ON "agenda_item"("obra_codigo", "atividade_id");

ALTER TABLE "agenda_item"
    ADD CONSTRAINT "agenda_item_item_id_fkey"
    FOREIGN KEY ("item_id")
    REFERENCES "item_maquinario"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "agenda_item"
    ADD CONSTRAINT "agenda_item_obra_codigo_fkey"
    FOREIGN KEY ("obra_codigo")
    REFERENCES "obra"("codigo")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "agenda_item"
    ADD CONSTRAINT "agenda_item_obra_codigo_atividade_id_fkey"
    FOREIGN KEY ("obra_codigo", "atividade_id")
    REFERENCES "atividade"("obra_codigo", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "agenda_item"
    ADD CONSTRAINT "agenda_item_alocacao_substituta_id_fkey"
    FOREIGN KEY ("alocacao_substituta_id")
    REFERENCES "agenda_item"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- UC-FER-04 / RF-FER-06.
CREATE TABLE "retirada" (
    "id" UUID NOT NULL,
    "agenda_id" UUID NOT NULL,
    "responsavel_id" UUID NOT NULL,
    "instante" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retirada_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "retirada_agenda_id_fkey"
        FOREIGN KEY ("agenda_id")
        REFERENCES "agenda_item"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "retirada_agenda_id_idx"
    ON "retirada"("agenda_id");

-- UC-FER-05 / RF-FER-07.
CREATE TABLE "devolucao" (
    "id" UUID NOT NULL,
    "retirada_id" UUID NOT NULL,
    "autor_id" UUID NOT NULL,
    "instante" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "condicao" TEXT NOT NULL,

    CONSTRAINT "devolucao_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "devolucao_retirada_id_fkey"
        FOREIGN KEY ("retirada_id")
        REFERENCES "retirada"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "devolucao_retirada_id_key"
    ON "devolucao"("retirada_id");

-- UC-FER-06 / RF-FER-08.
CREATE TABLE "bloqueio_item" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "inicio" TIMESTAMPTZ NOT NULL,
    "fim" TIMESTAMPTZ NOT NULL,
    "motivo" TEXT NOT NULL,
    "manutencao" BOOLEAN NOT NULL,
    "autor_id" UUID NOT NULL,
    "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "encerrado_em" TIMESTAMPTZ,
    "autor_encerramento_id" UUID,

    CONSTRAINT "bloqueio_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bloqueio_item_intervalo_check" CHECK ("fim" > "inicio"),
    CONSTRAINT "bloqueio_item_motivo_check" CHECK (length(trim("motivo")) > 0),
    CONSTRAINT "bloqueio_item_encerramento_check" CHECK (
        ("encerrado_em" IS NULL) = ("autor_encerramento_id" IS NULL)
    ),
    CONSTRAINT "bloqueio_item_item_id_fkey"
        FOREIGN KEY ("item_id")
        REFERENCES "item_maquinario"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "bloqueio_item_item_id_inicio_fim_idx"
    ON "bloqueio_item"("item_id", "inicio", "fim");

-- RF-FER-10: historico append-only, conforme precedente de historico_plano.
CREATE TABLE "historico_item" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "autor_id" UUID NOT NULL,
    "operacao" VARCHAR(40) NOT NULL,
    "dados" JSONB NOT NULL,
    "instante" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historico_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "historico_item_item_id_fkey"
        FOREIGN KEY ("item_id")
        REFERENCES "item_maquinario"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "historico_item_item_id_instante_id_idx"
    ON "historico_item"("item_id", "instante", "id");

CREATE FUNCTION impedir_alteracao_historico_item()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'O historico de maquinario permite somente inclusao.';
END;
$$;

CREATE TRIGGER "historico_item_imutavel"
    BEFORE UPDATE OR DELETE ON "historico_item"
    FOR EACH ROW
    EXECUTE FUNCTION impedir_alteracao_historico_item();

CREATE TRIGGER "historico_item_sem_truncate"
    BEFORE TRUNCATE ON "historico_item"
    FOR EACH STATEMENT
    EXECUTE FUNCTION impedir_alteracao_historico_item();

COMMIT;
