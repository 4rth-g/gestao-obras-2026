CREATE TABLE atualizacao_progresso (
 id UUID PRIMARY KEY,
 obra_codigo VARCHAR(20) NOT NULL,
 atividade_id UUID NOT NULL,
 versao_atividade INTEGER NOT NULL CHECK(versao_atividade>1),
 progresso_anterior NUMERIC(5,2) NOT NULL CHECK(progresso_anterior BETWEEN 0 AND 100),
 novo_progresso NUMERIC(5,2) NOT NULL CHECK(novo_progresso BETWEEN 0 AND 100),
 data_referencia DATE NOT NULL,
 autor_id UUID NOT NULL,
 instante TIMESTAMPTZ NOT NULL,
 origem VARCHAR(40) NOT NULL CHECK(origem IN ('Planejamento e Execução','Controle Operacional da Obra')),
 chave_origem VARCHAR(200),
 justificativa VARCHAR(500),
 inicio_real_anterior DATE,
 termino_real_anterior DATE,
 inicio_real DATE,
 termino_real DATE,
 CONSTRAINT atualizacao_progresso_atividade_fkey FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT atualizacao_progresso_versao_key UNIQUE(obra_codigo,atividade_id,versao_atividade),
 CONSTRAINT atualizacao_progresso_origem_chave_origem_key UNIQUE(origem,chave_origem),
 CONSTRAINT atualizacao_progresso_reducao_check CHECK(novo_progresso>=progresso_anterior OR COALESCE(char_length(btrim(justificativa)) BETWEEN 10 AND 500,false)),
 CONSTRAINT atualizacao_progresso_datas_check CHECK((novo_progresso=0 OR inicio_real IS NOT NULL) AND (novo_progresso<>100 OR termino_real IS NOT NULL) AND (novo_progresso=100 OR termino_real IS NULL) AND (termino_real IS NULL OR (inicio_real IS NOT NULL AND termino_real>=inicio_real))),
 CONSTRAINT atualizacao_progresso_chave_por_origem_check CHECK((origem='Planejamento e Execução' AND chave_origem IS NULL) OR (origem='Controle Operacional da Obra' AND COALESCE(char_length(btrim(chave_origem))>0,false)))
);
CREATE INDEX atualizacao_progresso_obra_atividade_instante_idx ON atualizacao_progresso(obra_codigo,atividade_id,instante,id);
CREATE FUNCTION proteger_atualizacao_progresso() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Atualização de progresso é imutável: somente inclusão'; END;
$$;
CREATE TRIGGER atualizacao_progresso_imutavel BEFORE UPDATE OR DELETE ON atualizacao_progresso FOR EACH ROW EXECUTE FUNCTION proteger_atualizacao_progresso();
CREATE TRIGGER atualizacao_progresso_sem_truncate BEFORE TRUNCATE ON atualizacao_progresso FOR EACH STATEMENT EXECUTE FUNCTION proteger_atualizacao_progresso();
