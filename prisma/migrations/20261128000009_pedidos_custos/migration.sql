-- Incremento COM-01 sobre a migration original de Fornecedores; valores legados preservados.
ALTER TABLE pedido ADD COLUMN chave_comando uuid, ADD COLUMN impressao char(64),
 ADD COLUMN autor_id uuid, ADD COLUMN aprovador_id uuid, ADD COLUMN aprovada_em timestamptz;
CREATE UNIQUE INDEX pedido_chave_comando_key ON pedido(chave_comando);
UPDATE pedido SET situacao=CASE situacao WHEN 'PENDENTE' THEN 'Pendente' WHEN 'APROVADO' THEN 'Aprovado'
 WHEN 'RECEBIDO_PARCIALMENTE' THEN 'Recebido parcialmente' WHEN 'RECEBIDO' THEN 'Recebido' ELSE situacao END;
ALTER TABLE pedido ALTER COLUMN situacao SET DEFAULT 'Pendente';
ALTER TABLE item_pedido ADD COLUMN preco_unitario numeric(18,4), ADD COLUMN unidade varchar(20);
UPDATE item_pedido SET preco_unitario=preco_unitario_centavos::numeric/100,
 unidade=COALESCE((SELECT unidade_estoque FROM material WHERE id=item_pedido.material_id),'un');
ALTER TABLE item_pedido ALTER COLUMN preco_unitario SET NOT NULL, ALTER COLUMN unidade SET NOT NULL;
ALTER TABLE item_pedido DROP COLUMN preco_unitario_centavos;
ALTER TABLE item_pedido ALTER COLUMN quantidade TYPE numeric(18,4), ALTER COLUMN quantidade_recebida TYPE numeric(18,4);
ALTER TABLE item_recebimento ALTER COLUMN quantidade TYPE numeric(18,4);
CREATE UNIQUE INDEX deposito_obra_codigo_id_key ON deposito(obra_codigo,id);
ALTER TABLE pedido ADD CONSTRAINT pedido_obra_codigo_fkey FOREIGN KEY(obra_codigo) REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE pedido ADD CONSTRAINT pedido_obra_codigo_deposito_id_fkey FOREIGN KEY(obra_codigo,deposito_id) REFERENCES deposito(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE item_pedido ADD CONSTRAINT item_pedido_material_id_fkey FOREIGN KEY(material_id) REFERENCES material(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE pedido ADD CONSTRAINT pedido_datas CHECK(prazo_entrega>=data_emissao) NOT VALID;
ALTER TABLE pedido ADD CONSTRAINT pedido_situacao CHECK(situacao IN ('Pendente','Aprovado','Recebido parcialmente','Recebido')) NOT VALID;
ALTER TABLE item_pedido ADD CONSTRAINT item_pedido_valores CHECK(quantidade>0 AND preco_unitario>=0 AND quantidade_recebida>=0 AND quantidade_recebida<=quantidade) NOT VALID;
ALTER TABLE item_pedido ADD CONSTRAINT item_pedido_tipo CHECK((material_id IS NOT NULL)::int+(descricao_servico IS NOT NULL)::int=1) NOT VALID;
CREATE TABLE sequencia_pedido(ano integer PRIMARY KEY, ultimo integer NOT NULL CHECK(ultimo BETWEEN 1 AND 999999));
INSERT INTO sequencia_pedido(ano,ultimo) SELECT substring(codigo FROM 4 FOR 4)::int, max(right(codigo,6)::int) FROM pedido WHERE codigo ~ '^PC-[0-9]{4}-[0-9]{6}$' GROUP BY 1;
CREATE TABLE custo(
 id uuid PRIMARY KEY, codigo varchar(50) NOT NULL UNIQUE,
 obra_codigo varchar(20) NOT NULL REFERENCES obra(codigo) ON DELETE RESTRICT ON UPDATE CASCADE,
 chave_origem varchar(120) NOT NULL UNIQUE, impressao char(64) NOT NULL, origem varchar(30) NOT NULL,
 pedido_id uuid REFERENCES pedido(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 categoria varchar(30) NOT NULL CHECK(categoria IN ('Mão de Obra','Materiais','Equipamentos','Serviços','Outros')),
 situacao varchar(20) NOT NULL CHECK(situacao IN ('Comprometido','Realizado')),
 data_fato date NOT NULL, valor numeric(18,2) NOT NULL,
 etapa_id uuid, atividade_id uuid, estornado_id uuid REFERENCES custo(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 CHECK(valor>=0 OR estornado_id IS NOT NULL),
 FOREIGN KEY(obra_codigo,etapa_id) REFERENCES etapa(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX custo_obra_codigo_data_fato_idx ON custo(obra_codigo,data_fato);
-- A FK de pedido de medição antes opcional agora dispõe da fonte oficial instalada.
CREATE UNIQUE INDEX pedido_obra_codigo_id_key ON pedido(obra_codigo,id);
ALTER TABLE medicao ADD CONSTRAINT medicao_pedido_id_fkey FOREIGN KEY(obra_codigo,pedido_id) REFERENCES pedido(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
