export type MetricsSourceId =
  | 'indicators'
  | 'processes'
  | 'incidents'
  | 'action_plans'
  | 'risks'
  | 'audits'
  | 'slas'
  | 'helpdesk'
  | 'surveys'
  | 'forms'
  | 'education'
  | 'documents';
export type MetricsMeasure =
  | 'count'
  | 'value'
  | 'goal'
  | 'progress'
  | 'risk_score'
  | 'lead_time'
  | 'impact_score'
  | 'complexity_score'
  | 'maturity_level';
export type MetricsAggregation = 'sum' | 'average';
export type MetricsGroup = 'month' | 'process' | 'status' | 'source' | 'none';
export type MetricsView = 'card' | 'bar' | 'line' | 'donut' | 'table';
export type MetricsWidth = 1 | 2 | 3;

export interface MetricsSource {
  id: MetricsSourceId;
  module: string;
  label: string;
  unit: string;
  measures: MetricsMeasure[];
}

export const METRICS_SOURCES: MetricsSource[] = [
  {
    id: 'indicators',
    module: 'indicators',
    label: 'Indicadores',
    unit: 'lançamentos',
    measures: ['count', 'value', 'goal'],
  },
  {
    id: 'processes',
    module: 'processes',
    label: 'Processos',
    unit: 'processos',
    measures: ['count', 'impact_score', 'complexity_score', 'maturity_level'],
  },
  {
    id: 'incidents',
    module: 'incidents',
    label: 'Incidentes',
    unit: 'incidentes',
    measures: ['count'],
  },
  {
    id: 'action_plans',
    module: 'action_plans',
    label: 'Planos de ação',
    unit: 'planos',
    measures: ['count', 'progress'],
  },
  {
    id: 'risks',
    module: 'risks',
    label: 'Riscos',
    unit: 'riscos',
    measures: ['count', 'risk_score'],
  },
  { id: 'audits', module: 'audits', label: 'Auditorias', unit: 'auditorias', measures: ['count'] },
  { id: 'slas', module: 'slas', label: 'SLAs', unit: 'acordos', measures: ['count', 'lead_time'] },
  { id: 'helpdesk', module: 'helpdesk', label: 'Helpdesk', unit: 'chamados', measures: ['count'] },
  { id: 'surveys', module: 'surveys', label: 'Pesquisas', unit: 'respostas', measures: ['count'] },
  {
    id: 'forms',
    module: 'form_builder',
    label: 'Formulários',
    unit: 'respostas',
    measures: ['count'],
  },
  {
    id: 'education',
    module: 'education',
    label: 'Educação',
    unit: 'conteúdos',
    measures: ['count'],
  },
  {
    id: 'documents',
    module: 'documents',
    label: 'Documentos',
    unit: 'documentos',
    measures: ['count'],
  },
];

export const MEASURE_LABELS: Record<MetricsMeasure, string> = {
  count: 'Quantidade',
  value: 'Resultado',
  goal: 'Meta',
  progress: 'Progresso (%)',
  risk_score: 'Pontuação de risco',
  lead_time: 'Prazo (horas)',
  impact_score: 'Impacto',
  complexity_score: 'Complexidade',
  maturity_level: 'Maturidade',
};

export const GROUP_LABELS: Record<MetricsGroup, string> = {
  month: 'Mês',
  process: 'Processo',
  status: 'Situação',
  source: 'Fonte',
  none: 'Registros',
};

export interface MetricsRow {
  id: string;
  entityId: string;
  source: MetricsSourceId;
  title: string;
  date: string;
  processId: string | null;
  status: string;
  value?: number | null;
  goal?: number | null;
  progress?: number | null;
  risk_score?: number | null;
  lead_time?: number | null;
  impact_score?: number | null;
  complexity_score?: number | null;
  maturity_level?: number | null;
}

export interface MetricsPanelFilters {
  from: string;
  to: string;
  processId: string;
  sourceId: MetricsSourceId | '';
  status: string;
  recordQuery: string;
}

export function filterMetricsRows(rows: MetricsRow[], filters: MetricsPanelFilters): MetricsRow[] {
  const query = filters.recordQuery
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
  return rows.filter((row) => {
    const date = row.date.slice(0, 10);
    return (
      (!filters.from || date >= filters.from) &&
      (!filters.to || date <= filters.to) &&
      (!filters.processId || row.processId === filters.processId) &&
      (!filters.sourceId || row.source === filters.sourceId) &&
      (!filters.status || row.status === filters.status) &&
      (!query ||
        row.title
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLocaleLowerCase('pt-BR')
          .includes(query))
    );
  });
}

export interface MetricsWidget {
  id: string;
  title: string;
  view: MetricsView;
  sources: MetricsSourceId[];
  measure: MetricsMeasure;
  aggregation: MetricsAggregation;
  groupBy: MetricsGroup;
  width: MetricsWidth;
  columns?: number;
  rows?: number;
  processId: string;
  status: string;
  recordIds: string[];
}

export interface MetricsDashboard {
  id: string;
  establishment_id: string;
  owner_id: string;
  title: string;
  widgets: MetricsWidget[];
  created_at: string;
  updated_at: string;
}

export interface MetricsBucket {
  key: string;
  label: string;
  value: number;
  count: number;
}

export function availableMeasures(sources: MetricsSourceId[]): MetricsMeasure[] {
  if (!sources.length) return ['count'];
  if (sources.length > 1) return ['count'];
  return METRICS_SOURCES.find((source) => source.id === sources[0])?.measures ?? ['count'];
}

export function sanitizeWidgets(
  value: unknown,
  allowed: ReadonlySet<MetricsSourceId>,
): MetricsWidget[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.slice(0, 40).flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Partial<MetricsWidget>;
    if (typeof raw.id !== 'string' || ids.has(raw.id)) return [];
    ids.add(raw.id);
    const sources = Array.isArray(raw.sources)
      ? [...new Set(raw.sources)].filter((source): source is MetricsSourceId => allowed.has(source))
      : [];
    if (!sources.length) return [];
    const measure = availableMeasures(sources).includes(raw.measure as MetricsMeasure)
      ? (raw.measure as MetricsMeasure)
      : 'count';
    const view: MetricsView = ['card', 'bar', 'line', 'donut', 'table'].includes(raw.view ?? '')
      ? (raw.view as MetricsView)
      : 'card';
    const groupBy: MetricsGroup = ['month', 'process', 'status', 'source', 'none'].includes(
      raw.groupBy ?? '',
    )
      ? (raw.groupBy as MetricsGroup)
      : 'month';
    return [
      {
        id: raw.id,
        title: typeof raw.title === 'string' ? raw.title.slice(0, 100) : 'Métrica',
        view,
        sources,
        measure,
        aggregation: raw.aggregation === 'average' ? ('average' as const) : ('sum' as const),
        groupBy:
          view === 'card' ? 'none' : groupBy === 'none' && view !== 'table' ? 'month' : groupBy,
        width: raw.width === 1 || raw.width === 2 || raw.width === 3 ? raw.width : 1,
        columns:
          typeof raw.columns === 'number' && Number.isInteger(raw.columns)
            ? Math.min(12, Math.max(3, raw.columns))
            : raw.width === 2
              ? 8
              : raw.width === 3
                ? 12
                : 4,
        rows:
          typeof raw.rows === 'number' && Number.isInteger(raw.rows)
            ? Math.min(18, Math.max(4, raw.rows))
            : raw.view === 'table'
              ? 9
              : raw.view === 'line'
                ? 7
                : 6,
        processId: typeof raw.processId === 'string' ? raw.processId : '',
        status: typeof raw.status === 'string' ? raw.status : '',
        recordIds: Array.isArray(raw.recordIds)
          ? raw.recordIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
          : [],
      },
    ];
  });
}

export function metricValue(row: MetricsRow, measure: MetricsMeasure): number | null {
  if (measure === 'count') return 1;
  const value = row[measure];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function metricsBuckets(
  rows: MetricsRow[],
  widget: MetricsWidget,
  processNames: ReadonlyMap<string, string>,
): MetricsBucket[] {
  const buckets = new Map<string, { label: string; sum: number; count: number }>();
  for (const row of rows) {
    const value = metricValue(row, widget.measure);
    if (value === null) continue;
    const key =
      widget.groupBy === 'month'
        ? row.date.slice(0, 7)
        : widget.groupBy === 'process'
          ? (row.processId ?? '')
          : widget.groupBy === 'status'
            ? row.status
            : widget.groupBy === 'source'
              ? row.source
              : 'all';
    const label =
      widget.groupBy === 'month' && /^\d{4}-\d{2}$/.test(key)
        ? `${key.slice(5, 7)}/${key.slice(0, 4)}`
        : widget.groupBy === 'process'
          ? (processNames.get(key) ?? (key ? 'Processo indisponível' : 'Sem processo'))
          : widget.groupBy === 'source'
            ? (METRICS_SOURCES.find((source) => source.id === key)?.label ?? key)
            : widget.groupBy === 'none'
              ? 'Total'
              : key || 'Não informado';
    const bucket = buckets.get(key) ?? { label, sum: 0, count: 0 };
    bucket.sum += value;
    bucket.count++;
    buckets.set(key, bucket);
  }
  return [...buckets.entries()]
    .map(([key, item]) => ({
      key,
      label: item.label,
      count: item.count,
      value:
        widget.measure !== 'count' && widget.aggregation === 'average'
          ? item.sum / item.count
          : item.sum,
    }))
    .sort((a, b) =>
      widget.groupBy === 'month'
        ? a.key.localeCompare(b.key)
        : b.value - a.value || a.label.localeCompare(b.label),
    );
}
