-- Carga demonstrativa para o Ambiente de Homologação.
-- Remove somente o organograma demonstrativo que foi inserido por engano no HMSF.
BEGIN;

DELETE FROM public.organization_chart_versions
WHERE establishment_id = '8c50b1d4-16df-4407-a3e3-0de8488e53cf'
  AND chart_id = '8d804b6b-aa0a-4428-a5a7-39d688425a79'
  AND title = 'Organograma institucional — modelo demonstrativo';

DO $seed$
DECLARE
  target_establishment constant uuid := '00000000-0000-4000-8000-000000000001';
  author_id constant uuid := '1eacc85f-4737-4219-86e2-d58fbe42ddcb';
  target_chart constant uuid := '8d804b6b-aa0a-4428-a5a7-39d688425a79';
  direction uuid := gen_random_uuid();
  production uuid := gen_random_uuid();
  quality uuid := gen_random_uuid();
  finance uuid := gen_random_uuid();
  hr uuid := gen_random_uuid();
  maintenance uuid := gen_random_uuid();
  safety uuid := gen_random_uuid();
  logistics uuid := gen_random_uuid();
  commercial uuid := gen_random_uuid();
  purchasing uuid := gen_random_uuid();
  engineering uuid := gen_random_uuid();
  technology uuid := gen_random_uuid();
  controlling uuid := gen_random_uuid();
  version_index integer;
  version_note text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.organization_chart_versions
    WHERE establishment_id = target_establishment AND chart_id = target_chart
  ) THEN
    RAISE NOTICE 'O organograma demonstrativo já existe em Homologação; nenhuma versão adicional foi inserida';
  ELSE
    FOR version_index IN 1..4 LOOP
      version_note := CASE version_index
        WHEN 1 THEN 'Histórico demonstrativo 1/3: direção e áreas principais'
        WHEN 2 THEN 'Histórico demonstrativo 2/3: pessoas, manutenção e segurança'
        WHEN 3 THEN 'Histórico demonstrativo 3/3: logística, comercial e compras'
        ELSE 'Versão atual demonstrativa: engenharia, tecnologia e controladoria'
      END;

      INSERT INTO public.organization_chart_versions (
        establishment_id, chart_id, title, description, change_note,
        nodes, created_by, created_at
      )
      SELECT
        target_establishment,
        target_chart,
        'Organograma institucional — modelo demonstrativo',
        'Estrutura ilustrativa para validação no Ambiente de Homologação. Titulares e quantitativos ainda não foram informados.',
        version_note,
        jsonb_agg(
          jsonb_build_object(
            'id', n.id::text,
            'parent_id', n.parent_id::text,
            'position', n.position,
            'person_name', '',
            'department', n.department,
            'color', n.color,
            'headcount', 0,
            'vacancies', 0,
            'order_index', n.order_index
          ) ORDER BY n.order_index
        ),
        author_id,
        clock_timestamp()
      FROM (VALUES
        (direction, NULL::uuid, 'Direção Geral', 'Direção Geral', '#168a7a', 0, 1),
        (production, direction, 'Diretoria de Produção', 'Produção', '#346b9c', 1, 1),
        (quality, direction, 'Gerência da Qualidade', 'Qualidade', '#168a7a', 2, 1),
        (finance, direction, 'Diretoria Administrativa e Financeira', 'Administrativo e Financeiro', '#657886', 3, 1),
        (hr, direction, 'Gerência de Pessoas', 'Recursos Humanos', '#8b5ea3', 4, 2),
        (maintenance, production, 'Coordenação de Manutenção', 'Produção', '#346b9c', 5, 2),
        (safety, quality, 'Saúde e Segurança do Trabalho', 'Qualidade', '#168a7a', 6, 2),
        (logistics, production, 'Coordenação de Logística', 'Produção', '#346b9c', 7, 3),
        (commercial, direction, 'Diretoria Comercial', 'Comercial', '#bc4761', 8, 3),
        (purchasing, finance, 'Setor de Compras', 'Administrativo e Financeiro', '#657886', 9, 3),
        (engineering, production, 'Engenharia de Processos', 'Produção', '#346b9c', 10, 4),
        (technology, finance, 'Tecnologia da Informação', 'Administrativo e Financeiro', '#657886', 11, 4),
        (controlling, finance, 'Controladoria', 'Administrativo e Financeiro', '#657886', 12, 4)
      ) AS n(id, parent_id, position, department, color, order_index, since_version)
      WHERE n.since_version <= version_index;
    END LOOP;
  END IF;
END
$seed$;

COMMIT;
