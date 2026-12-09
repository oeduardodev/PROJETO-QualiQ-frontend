-- Immutable organogram snapshots. The highest version is the current chart.
UPDATE public.profiles
SET edit_access = array_append(edit_access, 'organograma/painel')
WHERE role <> 'implantacao'
  AND 'dimensoes' = ANY(edit_access)
  AND NOT ('organograma/painel' = ANY(edit_access));

UPDATE public.custom_roles
SET edit_access = array_append(edit_access, 'organograma/painel')
WHERE 'dimensoes' = ANY(edit_access)
  AND NOT ('organograma/painel' = ANY(edit_access));

CREATE OR REPLACE FUNCTION public.user_can_edit_organogram()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active AND p.role <> 'implantacao'
      AND 'strategy' = ANY(p.module_access)
      AND 'organograma/painel' = ANY(p.edit_access)
      AND public.establishment_has_module('strategy')
  );
$$;
REVOKE ALL ON FUNCTION public.user_can_edit_organogram() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_can_edit_organogram() TO authenticated;

CREATE TABLE public.organization_chart_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  establishment_id uuid NOT NULL DEFAULT public.current_establishment_id()
    REFERENCES public.establishments(id) ON DELETE CASCADE,
  chart_id uuid NOT NULL,
  version_number integer NOT NULL DEFAULT 1 CHECK (version_number > 0),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 120),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  change_note text NOT NULL DEFAULT '' CHECK (length(change_note) <= 500),
  nodes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (
    jsonb_typeof(nodes) = 'array'
    AND jsonb_array_length(nodes) <= 200
    AND octet_length(nodes::text) <= 262144
  ),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (establishment_id, chart_id, version_number)
);
CREATE INDEX organization_chart_versions_recent_idx
  ON public.organization_chart_versions(establishment_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.assign_organization_chart_version()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- Serialize saves for the same chart, including its first version.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.chart_id::text, 0));
  SELECT coalesce(max(v.version_number), 0) + 1 INTO NEW.version_number
  FROM public.organization_chart_versions v
  WHERE v.establishment_id = NEW.establishment_id AND v.chart_id = NEW.chart_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER organization_chart_version_number BEFORE INSERT
  ON public.organization_chart_versions FOR EACH ROW
  EXECUTE FUNCTION public.assign_organization_chart_version();
CREATE TRIGGER organization_chart_tenant_guard BEFORE INSERT
  ON public.organization_chart_versions FOR EACH ROW
  EXECUTE FUNCTION public.enforce_tenant_row();

ALTER TABLE public.organization_chart_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY organization_chart_versions_read ON public.organization_chart_versions
  FOR SELECT TO authenticated
  USING (establishment_id = public.current_establishment_id()
    AND public.user_has_module_access('strategy'));
CREATE POLICY organization_chart_versions_insert ON public.organization_chart_versions
  FOR INSERT TO authenticated
  WITH CHECK (establishment_id = public.current_establishment_id()
    AND created_by = auth.uid() AND public.user_can_edit_organogram());
REVOKE ALL ON public.organization_chart_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.organization_chart_versions TO authenticated;
