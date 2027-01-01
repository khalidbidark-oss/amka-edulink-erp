-- Additive IdCardTemplate.design_config_json column (Zero Data Loss)
ALTER TABLE "id_card_templates" ADD COLUMN IF NOT EXISTS "design_config_json" JSONB;
