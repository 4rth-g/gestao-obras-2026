CREATE TABLE dependencia (
 id UUID NOT NULL,
 obra_codigo VARCHAR(20) NOT NULL,
 versao INTEGER NOT NULL DEFAULT 1 CHECK (versao > 0),
 predecessora_id UUID NOT NULL,
 sucessora_id UUID NOT NULL,
 tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('Término-Início','Início-Início','Término-Término','Início-Término')),
 defasagem INTEGER NOT NULL DEFAULT 0,
 CONSTRAINT dependencia_pkey PRIMARY KEY(id),
 CONSTRAINT dependencia_atividades_distintas_check CHECK (predecessora_id <> sucessora_id),
 CONSTRAINT dependencia_obra_codigo_fkey FOREIGN KEY(obra_codigo) REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT dependencia_obra_codigo_predecessora_id_fkey FOREIGN KEY(obra_codigo,predecessora_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT dependencia_obra_codigo_sucessora_id_fkey FOREIGN KEY(obra_codigo,sucessora_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX dependencia_obra_codigo_predecessora_id_idx ON dependencia(obra_codigo,predecessora_id);
CREATE INDEX dependencia_obra_codigo_sucessora_id_idx ON dependencia(obra_codigo,sucessora_id);
