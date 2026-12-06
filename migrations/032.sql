ALTER TABLE catalog_products ADD COLUMN has_loss boolean NOT NULL DEFAULT false;
UPDATE catalog_products SET has_loss=true WHERE lower(name) IN ('piña','pina');
