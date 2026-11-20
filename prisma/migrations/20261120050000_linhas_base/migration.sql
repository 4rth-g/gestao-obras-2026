CREATE TABLE linha_base (
 id UUID PRIMARY KEY,
 obra_codigo VARCHAR(20) NOT NULL REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE,
 numero INTEGER NOT NULL CHECK(numero>0),
 nome VARCHAR(80) NOT NULL CHECK(char_length(btrim(nome)) BETWEEN 3 AND 80),
 autor_id UUID NOT NULL,
 instante TIMESTAMPTZ NOT NULL,
 plano JSONB NOT NULL CHECK((jsonb_typeof(plano)='object' AND plano ?& ARRAY['codigoObra','etapas','atividades','dependencias','marcos'] AND plano->>'codigoObra'=obra_codigo AND jsonb_typeof(plano->'etapas')='array' AND jsonb_typeof(plano->'atividades')='array' AND jsonb_typeof(plano->'dependencias')='array' AND jsonb_typeof(plano->'marcos')='array') IS TRUE),
 CONSTRAINT linha_base_obra_codigo_numero_key UNIQUE(obra_codigo,numero)
);
CREATE FUNCTION proteger_linha_base() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Linha de base aprovada é imutável: somente inclusão'; END;
$$;
CREATE TRIGGER linha_base_imutavel BEFORE UPDATE OR DELETE ON linha_base FOR EACH ROW EXECUTE FUNCTION proteger_linha_base();
CREATE TRIGGER linha_base_sem_truncate BEFORE TRUNCATE ON linha_base FOR EACH STATEMENT EXECUTE FUNCTION proteger_linha_base();
