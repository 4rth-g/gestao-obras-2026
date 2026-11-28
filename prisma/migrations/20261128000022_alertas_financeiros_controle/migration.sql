-- Estimativas de ocorrências são avisos, nunca lançamentos em custo.
CREATE TABLE alerta_financeiro_controle (
 ocorrencia_id uuid PRIMARY KEY,
 obra_codigo varchar(20) NOT NULL,
 chave_origem varchar(24) NOT NULL UNIQUE,
 estimativa_centavos bigint NOT NULL CHECK (estimativa_centavos BETWEEN 1 AND 9007199254740991),
 mensagem varchar(2000) NOT NULL CHECK (length(btrim(mensagem)) > 0),
 impressao char(64) NOT NULL,
 criada_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE (obra_codigo,ocorrencia_id),
 FOREIGN KEY (obra_codigo,ocorrencia_id) REFERENCES ocorrencia(obra_codigo,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX alerta_financeiro_controle_obra ON alerta_financeiro_controle(obra_codigo);
CREATE FUNCTION preservar_alerta_financeiro_controle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Alerta financeiro de ocorrência é imutável'; END;
$$;
CREATE TRIGGER alerta_financeiro_controle_imutavel BEFORE UPDATE OR DELETE ON alerta_financeiro_controle
FOR EACH ROW EXECUTE FUNCTION preservar_alerta_financeiro_controle();
