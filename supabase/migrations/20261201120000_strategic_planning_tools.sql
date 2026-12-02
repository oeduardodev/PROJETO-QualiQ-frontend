-- The three planning methods belong to the core strategy module.
UPDATE public.module_catalog
SET is_base = true, implemented = true
WHERE id = 'strategy_tools';

ALTER TABLE public.swot_analyses ADD COLUMN sections jsonb NOT NULL DEFAULT '[{"key":"forcas","label":"Forças"},{"key":"fraquezas","label":"Fraquezas"},{"key":"oportunidades","label":"Oportunidades"},{"key":"ameacas","label":"Ameaças"}]'::jsonb;
ALTER TABLE public.pestel_analyses ADD COLUMN sections jsonb NOT NULL DEFAULT '[{"key":"politico","label":"Político"},{"key":"economico","label":"Econômico"},{"key":"social","label":"Social"},{"key":"tecnologico","label":"Tecnológico"},{"key":"ambiental","label":"Ambiental"},{"key":"legal","label":"Legal"}]'::jsonb;
ALTER TABLE public.porter_analyses ADD COLUMN sections jsonb NOT NULL DEFAULT '[{"key":"rivalidade","label":"Rivalidade entre concorrentes"},{"key":"novos_entrantes","label":"Ameaça de novos entrantes"},{"key":"fornecedores","label":"Poder dos fornecedores"},{"key":"compradores","label":"Poder dos compradores"},{"key":"substitutos","label":"Ameaça de substitutos"}]'::jsonb;

ALTER TABLE public.swot_items DROP CONSTRAINT IF EXISTS swot_items_quadrant_check;
ALTER TABLE public.pestel_items DROP CONSTRAINT IF EXISTS pestel_items_dimension_check;
ALTER TABLE public.porter_forces DROP CONSTRAINT IF EXISTS porter_forces_force_check;

-- Categories remain fully configurable while keeping each entry attached to its analysis.
ALTER TABLE public.swot_analyses ADD CONSTRAINT swot_sections_array CHECK (jsonb_typeof(sections) = 'array');
ALTER TABLE public.pestel_analyses ADD CONSTRAINT pestel_sections_array CHECK (jsonb_typeof(sections) = 'array');
ALTER TABLE public.porter_analyses ADD CONSTRAINT porter_sections_array CHECK (jsonb_typeof(sections) = 'array');
