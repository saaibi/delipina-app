ALTER TABLE inventory_stock ADD COLUMN catalog_product_id uuid UNIQUE REFERENCES catalog_products(id);
ALTER TABLE inventory_stock DROP CONSTRAINT inventory_stock_identity;
ALTER TABLE inventory_stock ADD CONSTRAINT inventory_stock_identity CHECK ((unit='kg' AND product_id IS NULL) OR (product_id IS NOT NULL AND unit='product:'||product_id::text) OR (catalog_product_id IS NOT NULL AND product_id IS NULL AND unit='catalog:'||catalog_product_id::text));
ALTER TABLE inventory_product_effects ADD COLUMN stock_unit text REFERENCES inventory_stock(unit);
UPDATE inventory_product_effects SET stock_unit='product:'||product_id::text;
CREATE TABLE inventory_equivalences(product_id uuid PRIMARY KEY REFERENCES products(id),unit text NOT NULL,kg_per_unit numeric(18,6) NOT NULL CHECK(kg_per_unit>0));
UPDATE inventory_stock SET catalog_product_id=(SELECT id FROM catalog_products WHERE lower(name) IN ('piña','pina') ORDER BY id LIMIT 1) WHERE unit='kg';
-- Preserve existing variant balances and original movements. Only known weight units are consolidated.
CREATE TABLE inventory_legacy_weights(stock_unit text PRIMARY KEY REFERENCES inventory_stock(unit),target_unit text NOT NULL,factor numeric NOT NULL,original_quantity numeric NOT NULL);
INSERT INTO inventory_legacy_weights SELECT s.unit,COALESCE((SELECT unit FROM inventory_stock WHERE catalog_product_id=p.catalog_product_id),'catalog:'||p.catalog_product_id::text),CASE lower(s.measurement_unit) WHEN 'kg' THEN 1 WHEN 'arroba' THEN 12.5 ELSE 0.5 END,s.quantity FROM inventory_stock s JOIN products p ON p.id=s.product_id WHERE p.catalog_product_id IS NOT NULL AND lower(s.measurement_unit) IN ('kg','lb','libra','arroba');
INSERT INTO inventory_stock(unit,catalog_product_id,measurement_unit,quantity) SELECT w.target_unit,p.catalog_product_id,'kg',0 FROM inventory_legacy_weights w JOIN inventory_stock s ON s.unit=w.stock_unit JOIN products p ON p.id=s.product_id WHERE w.target_unit<>'kg' GROUP BY w.target_unit,p.catalog_product_id ON CONFLICT(unit) DO NOTHING;
UPDATE inventory_stock s SET quantity=s.quantity+x.quantity FROM (SELECT target_unit,sum(original_quantity*factor) quantity FROM inventory_legacy_weights GROUP BY target_unit) x WHERE s.unit=x.target_unit;
UPDATE inventory_lots l SET remaining_kg=round(l.remaining_kg*w.factor,3),stock_unit=w.target_unit FROM inventory_legacy_weights w WHERE l.stock_unit=w.stock_unit;
UPDATE inventory_product_effects e SET quantity=round(e.quantity*w.factor,3),stock_unit=w.target_unit,details=(SELECT jsonb_agg(d||jsonb_build_object('quantity',round((d->>'quantity')::numeric*w.factor,3))) FROM jsonb_array_elements(e.details) d) FROM inventory_legacy_weights w WHERE e.stock_unit=w.stock_unit;
UPDATE inventory_stock s SET quantity=0 FROM inventory_legacy_weights w WHERE s.unit=w.stock_unit;
