ALTER TABLE inventory_stock DROP CONSTRAINT inventory_stock_unit_check;
ALTER TABLE inventory_stock ADD COLUMN product_id uuid UNIQUE REFERENCES products(id);
ALTER TABLE inventory_stock ADD COLUMN measurement_unit text NOT NULL DEFAULT 'kg';
ALTER TABLE inventory_stock ADD CONSTRAINT inventory_stock_identity CHECK ((unit='kg' AND product_id IS NULL) OR (product_id IS NOT NULL AND unit='product:'||product_id::text));
ALTER TABLE inventory_lots ADD COLUMN stock_unit text NOT NULL DEFAULT 'kg' REFERENCES inventory_stock(unit);
CREATE INDEX inventory_lots_product_fifo_idx ON inventory_lots(stock_unit,received_on,created_at,id) WHERE remaining_kg>0;
CREATE TABLE inventory_product_effects(order_id uuid REFERENCES orders(id),product_id uuid REFERENCES products(id),quantity numeric(18,3) NOT NULL CHECK(quantity>0),refunded boolean NOT NULL DEFAULT false,details jsonb NOT NULL,PRIMARY KEY(order_id,product_id));
