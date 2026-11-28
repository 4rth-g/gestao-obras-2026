CREATE TABLE pendencia_valoracao_material (
 movimentacao_id uuid PRIMARY KEY REFERENCES movimentacao_material(id),
 obra_codigo varchar(20) NOT NULL REFERENCES obra(codigo),atividade_id uuid NOT NULL,material_id uuid NOT NULL REFERENCES material(id),
 quantidade numeric(18,4) NOT NULL CHECK(quantidade>0),impressao char(64) NOT NULL,
 criada_em timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id)
);
CREATE TRIGGER pendencia_valoracao_historica BEFORE UPDATE OR DELETE ON pendencia_valoracao_material FOR EACH ROW EXECUTE FUNCTION preservar_registro_controle();
