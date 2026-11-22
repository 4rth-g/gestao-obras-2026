CREATE UNIQUE INDEX atividade_obra_codigo_id_key ON atividade(obra_codigo,id);
CREATE TABLE marco (
 id UUID NOT NULL,
 obra_codigo VARCHAR(20) NOT NULL,
 versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0),
 nome VARCHAR(160) NOT NULL CHECK (length(trim(nome)) BETWEEN 3 AND 160),
 data DATE NOT NULL,
 natureza VARCHAR(10) NOT NULL CHECK (natureza IN ('Decisão','Entrega','Controle')),
 descricao TEXT,
 etapa_id UUID,
 atividade_id UUID,
 cancelado BOOLEAN NOT NULL DEFAULT false,
 CONSTRAINT marco_pkey PRIMARY KEY(id),
 CONSTRAINT marco_vinculo_unico_check CHECK (NOT (etapa_id IS NOT NULL AND atividade_id IS NOT NULL)),
 CONSTRAINT marco_obra_codigo_fkey FOREIGN KEY(obra_codigo) REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT marco_obra_codigo_etapa_id_fkey FOREIGN KEY(obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT marco_obra_codigo_atividade_id_fkey FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX marco_obra_codigo_data_id_idx ON marco(obra_codigo,data,id);
CREATE INDEX marco_obra_codigo_etapa_id_idx ON marco(obra_codigo,etapa_id);
CREATE INDEX marco_obra_codigo_atividade_id_idx ON marco(obra_codigo,atividade_id);
