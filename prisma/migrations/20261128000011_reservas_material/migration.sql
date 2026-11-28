ALTER TABLE reserva_material ADD COLUMN chave_comando uuid, ADD COLUMN impressao char(64), ADD COLUMN versao integer NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX reserva_material_chave_comando_key ON reserva_material(chave_comando);
ALTER TABLE reserva_material ADD CONSTRAINT reserva_material_atividade_fkey FOREIGN KEY(obra_codigo,atividade_id) REFERENCES atividade(obra_codigo,id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE reserva_material ADD CONSTRAINT reserva_material_quantidades CHECK(quantidade_reservada>0 AND quantidade_atendida>=0 AND quantidade_atendida<=quantidade_reservada) NOT VALID;
ALTER TABLE reserva_material ADD CONSTRAINT reserva_material_situacao CHECK(situacao IN ('Ativa','Parcialmente atendida','Atendida','Cancelada','Expirada')) NOT VALID;
CREATE TABLE historico_reserva_material(
 id uuid PRIMARY KEY, reserva_id uuid NOT NULL REFERENCES reserva_material(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 operacao varchar(30) NOT NULL, situacao varchar(30) NOT NULL,
 quantidade_reservada numeric(18,4) NOT NULL, quantidade_atendida numeric(18,4) NOT NULL,
 autor_id uuid, instante timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX historico_reserva_material_reserva_id_instante_idx ON historico_reserva_material(reserva_id,instante);
-- Proteção da invariante também para consumidores externos e concorrência SQL.
CREATE FUNCTION verificar_saldo_reservas_material() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fisico numeric; reservado numeric;
BEGIN
 SELECT saldo_fisico INTO fisico FROM deposito_material WHERE deposito_id=NEW.deposito_id AND material_id=NEW.material_id FOR UPDATE;
 SELECT COALESCE(sum(quantidade_reservada-quantidade_atendida),0) INTO reservado FROM reserva_material
 WHERE deposito_id=NEW.deposito_id AND material_id=NEW.material_id AND situacao IN ('Ativa','Parcialmente atendida');
 IF COALESCE(fisico,0)<0 OR reservado>COALESCE(fisico,0) THEN RAISE EXCEPTION 'Saldo disponível insuficiente' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER reserva_material_saldo AFTER INSERT OR UPDATE ON reserva_material DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verificar_saldo_reservas_material();
CREATE CONSTRAINT TRIGGER deposito_material_saldo_reservas AFTER INSERT OR UPDATE ON deposito_material DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verificar_saldo_reservas_material();
