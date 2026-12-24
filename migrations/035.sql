ALTER TABLE native_push_devices ADD COLUMN platform text NOT NULL DEFAULT 'android' CHECK (platform IN ('android','ios'));
