CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE alocacao_pessoa (
 id UUID PRIMARY KEY, codigo TEXT NOT NULL UNIQUE,
 obra_codigo VARCHAR(20) NOT NULL, atividade_id UUID NOT NULL,
 pessoa_id UUID NOT NULL REFERENCES pessoa(id), equipe_id UUID REFERENCES equipe(id),
 lote_equipe UUID, inicio DATE NOT NULL, fim DATE NOT NULL,
 diaria_snapshot NUMERIC(18,2) NOT NULL CHECK(diaria_snapshot>=0),
 concluida_em TIMESTAMPTZ, chave_comando UUID NOT NULL, impressao CHAR(64) NOT NULL, autor_id UUID NOT NULL,
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT,
 CHECK(fim>=inicio), CHECK((equipe_id IS NULL)=(lote_equipe IS NULL)),
 UNIQUE(chave_comando,pessoa_id),
 CONSTRAINT alocacao_pessoa_sem_sobreposicao EXCLUDE USING gist
 (pessoa_id WITH =, daterange(inicio,fim,'[]') WITH &&)
);
CREATE INDEX alocacao_pessoa_obra_codigo_atividade_id_idx ON alocacao_pessoa(obra_codigo,atividade_id);
