-- Preserva os registros existentes; valida novas referências.
ALTER TABLE item_maquinario ADD CONSTRAINT item_maquinario_pedido_real FOREIGN KEY(item_pedido_id) REFERENCES item_pedido(id) NOT VALID;
