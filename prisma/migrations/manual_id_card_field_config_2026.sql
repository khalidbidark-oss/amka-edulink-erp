-- Additive IdCardTemplate.field_config_json column (Zero Data Loss)
ALTER TABLE "id_card_templates" ADD COLUMN IF NOT EXISTS "field_config_json" JSONB;
