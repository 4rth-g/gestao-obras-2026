ALTER TABLE material ADD COLUMN versao integer NOT NULL DEFAULT 1;
CREATE TABLE unidade_material(valor varchar(20) PRIMARY KEY);
CREATE TABLE categoria_material(valor varchar(60) PRIMARY KEY);
INSERT INTO unidade_material(valor) SELECT DISTINCT unidade_estoque FROM material;
INSERT INTO categoria_material(valor) SELECT DISTINCT categoria FROM material;
CREATE TABLE sequencia_material(ano integer PRIMARY KEY,ultimo integer NOT NULL CHECK(ultimo>0));
INSERT INTO sequencia_material(ano,ultimo) SELECT substring(codigo_interno FROM 5 FOR 4)::int,max(right(codigo_interno,6)::int) FROM material WHERE codigo_interno ~ '^MAT-[0-9]{4}-[0-9]{6}$' GROUP BY 1;
CREATE TABLE historico_catalogo_material(id uuid PRIMARY KEY,material_id uuid NOT NULL REFERENCES material(id) ON DELETE RESTRICT ON UPDATE CASCADE,operacao varchar(20) NOT NULL,autor_id uuid NOT NULL,instante timestamptz NOT NULL DEFAULT now(),dados jsonb NOT NULL);
CREATE INDEX historico_catalogo_material_material_id_instante_idx ON historico_catalogo_material(material_id,instante);
