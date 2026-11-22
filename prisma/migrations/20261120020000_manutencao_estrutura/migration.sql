ALTER TABLE etapa ADD COLUMN versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0);
ALTER TABLE atividade ADD COLUMN versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0);
CREATE TABLE referencia_etapa (
 obra_codigo VARCHAR(20) NOT NULL,
 etapa_id UUID NOT NULL,
 origem VARCHAR(20) NOT NULL CHECK (origem IN ('Marco','LinhaBase','Externa')),
 chave VARCHAR(160) NOT NULL CHECK (length(trim(chave)) > 0),
 CONSTRAINT referencia_etapa_pkey PRIMARY KEY (obra_codigo,etapa_id,origem,chave),
 CONSTRAINT referencia_etapa_obra_codigo_etapa_id_fkey FOREIGN KEY (obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE
);
