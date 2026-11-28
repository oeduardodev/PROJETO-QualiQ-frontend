import { describe, expect, it } from 'vitest';
import {
  availableMeasures,
  filterMetricsRows,
  metricsBuckets,
  sanitizeWidgets,
  type MetricsRow,
  type MetricsPanelFilters,
  type MetricsWidget,
} from './metrics.models';

const widget: MetricsWidget = {
  id: 'w1',
  title: 'Incidentes',
  view: 'bar',
  sources: ['incidents'],
  measure: 'count',
  aggregation: 'sum',
  groupBy: 'month',
  width: 1,
  processId: '',
  status: '',
  recordIds: [],
};

describe('painéis de Métricas', () => {
  it('combina filtros do painel e busca por nome sem exigir acentos', () => {
    const rows: MetricsRow[] = [
      {
        id: '1',
        entityId: '1',
        source: 'incidents',
        title: 'Reclamação do cliente',
        date: '2026-11-10',
        processId: 'p1',
        status: 'Aberto',
      },
      {
        id: '2',
        entityId: '2',
        source: 'incidents',
        title: 'Reclamação resolvida',
        date: '2026-11-11',
        processId: 'p1',
        status: 'Fechado',
      },
      {
        id: '3',
        entityId: '3',
        source: 'risks',
        title: 'Reclamação operacional',
        date: '2026-11-10',
        processId: 'p1',
        status: 'Aberto',
      },
    ];
    const filters: MetricsPanelFilters = {
      from: '2026-11-01',
      to: '2026-11-30',
      processId: 'p1',
      sourceId: 'incidents',
      status: 'Aberto',
      recordQuery: 'reclamacao',
    };
    expect(filterMetricsRows(rows, filters).map((row) => row.id)).toEqual(['1']);
    expect(filterMetricsRows(rows, { ...filters, from: '2026-11-11' })).toEqual([]);
  });

  it('remove fontes sem acesso e restringe medidas ao cruzar fontes', () => {
    const saved = [
      { ...widget, sources: ['incidents', 'risks'], measure: 'risk_score' },
      { ...widget, id: 'w2', sources: ['risks'], title: 'Privado' },
    ];
    const allowed = new Set(['incidents'] as const);
    const result = sanitizeWidgets(saved, allowed);
    expect(result).toHaveLength(1);
    expect(result[0].sources).toEqual(['incidents']);
    expect(result[0].measure).toBe('count');
    expect(availableMeasures(['incidents', 'risks'])).toEqual(['count']);
  });

  it('agrupa registros de fontes diferentes por mês sem misturar métricas numéricas', () => {
    const rows: MetricsRow[] = [
      {
        id: '1',
        entityId: '1',
        source: 'incidents',
        title: 'A',
        date: '2026-11-01',
        processId: 'p',
        status: 'open',
      },
      {
        id: '2',
        entityId: '2',
        source: 'risks',
        title: 'B',
        date: '2026-11-03',
        processId: 'p',
        status: 'open',
        risk_score: 9,
      },
      {
        id: '3',
        entityId: '3',
        source: 'incidents',
        title: 'C',
        date: '2026-10-01',
        processId: null,
        status: 'closed',
      },
    ];
    expect(metricsBuckets(rows, { ...widget, sources: ['incidents', 'risks'] }, new Map())).toEqual(
      [
        { key: '2026-10', label: '10/2026', value: 1, count: 1 },
        { key: '2026-11', label: '11/2026', value: 2, count: 2 },
      ],
    );
  });

  it('calcula a média apenas sobre valores numéricos disponíveis', () => {
    const rows: MetricsRow[] = [
      {
        id: '1',
        entityId: 'a',
        source: 'indicators',
        title: 'A',
        date: '2026-11-01',
        processId: null,
        status: 'Lançado',
        value: 10,
      },
      {
        id: '2',
        entityId: 'a',
        source: 'indicators',
        title: 'A',
        date: '2026-11-02',
        processId: null,
        status: 'Lançado',
        value: 20,
      },
      {
        id: '3',
        entityId: 'b',
        source: 'indicators',
        title: 'B',
        date: '2026-11-03',
        processId: null,
        status: 'Lançado',
      },
    ];
    expect(
      metricsBuckets(
        rows,
        { ...widget, sources: ['indicators'], measure: 'value', aggregation: 'average' },
        new Map(),
      ),
    ).toEqual([{ key: '2026-11', label: '11/2026', value: 15, count: 2 }]);
  });

  it('preserva o tamanho ajustado e limita valores inválidos na grade', () => {
    const allowed = new Set(['incidents'] as const);
    const [resized, legacy] = sanitizeWidgets(
      [
        { ...widget, columns: 20, rows: 30 },
        { ...widget, id: 'w2', width: 2, view: 'table', columns: undefined, rows: undefined },
      ],
      allowed,
    );
    expect(resized.columns).toBe(12);
    expect(resized.rows).toBe(18);
    expect(legacy.columns).toBe(8);
    expect(legacy.rows).toBe(9);
  });
});
