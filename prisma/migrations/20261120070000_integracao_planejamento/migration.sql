CREATE TABLE evento_controle_planejamento (
 id UUID PRIMARY KEY,
 tipo VARCHAR(30) NOT NULL CHECK(tipo IN ('AndamentoRegistrado','OcorrenciaPrazo','MedicaoReprovada')),
 chave_origem VARCHAR(160) NOT NULL CHECK(char_length(btrim(chave_origem))>0),
 obra_codigo VARCHAR(20) NOT NULL REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE,
 impressao CHAR(64) NOT NULL,
 resultado JSONB NOT NULL,
 CONSTRAINT evento_controle_planejamento_tipo_chave_origem_key UNIQUE(tipo,chave_origem)
);
CREATE TABLE impedimento_controle (
 id UUID PRIMARY KEY,
 obra_codigo VARCHAR(20) NOT NULL,
 atividade_id UUID NOT NULL,
 tipo VARCHAR(30) NOT NULL CHECK(tipo IN ('OcorrenciaPrazo','MedicaoReprovada')),
 chave_origem VARCHAR(160) NOT NULL,
 descricao TEXT NOT NULL CHECK(char_length(btrim(descricao))>0),
 inicio DATE NOT NULL,
 termino DATE NOT NULL CHECK(termino>=inicio),
 autor_id UUID NOT NULL,
 instante TIMESTAMPTZ NOT NULL,
 CONSTRAINT impedimento_controle_atividade_fkey FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT impedimento_controle_tipo_chave_origem_key UNIQUE(tipo,chave_origem)
);
CREATE INDEX impedimento_controle_obra_codigo_instante_idx ON impedimento_controle(obra_codigo,instante);
CREATE FUNCTION proteger_integracao_planejamento() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Registro de integração é imutável: somente inclusão'; END;
$$;
CREATE TRIGGER evento_controle_imutavel BEFORE UPDATE OR DELETE ON evento_controle_planejamento FOR EACH ROW EXECUTE FUNCTION proteger_integracao_planejamento();
CREATE TRIGGER evento_controle_sem_truncate BEFORE TRUNCATE ON evento_controle_planejamento FOR EACH STATEMENT EXECUTE FUNCTION proteger_integracao_planejamento();
CREATE TRIGGER impedimento_controle_imutavel BEFORE UPDATE OR DELETE ON impedimento_controle FOR EACH ROW EXECUTE FUNCTION proteger_integracao_planejamento();
CREATE TRIGGER impedimento_controle_sem_truncate BEFORE TRUNCATE ON impedimento_controle FOR EACH STATEMENT EXECUTE FUNCTION proteger_integracao_planejamento();
