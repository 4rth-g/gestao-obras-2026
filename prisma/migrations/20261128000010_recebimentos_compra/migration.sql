ALTER TABLE recebimento ADD COLUMN impressao char(64), ADD COLUMN autor_id uuid;
ALTER TABLE movimentacao_material ADD COLUMN chave_origem varchar(120);
CREATE UNIQUE INDEX movimentacao_material_chave_origem_key ON movimentacao_material(chave_origem);
CREATE TABLE sequencia_recebimento(ano integer PRIMARY KEY, ultimo integer NOT NULL CHECK(ultimo BETWEEN 1 AND 999999));
INSERT INTO sequencia_recebimento(ano,ultimo) SELECT substring(codigo FROM 4 FOR 4)::int, max(right(codigo,6)::int) FROM recebimento WHERE codigo ~ '^RC-[0-9]{4}-[0-9]{6}$' GROUP BY 1;
ALTER TABLE item_recebimento ADD CONSTRAINT item_recebimento_positivo CHECK(quantidade>0) NOT VALID;
