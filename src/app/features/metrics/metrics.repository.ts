import { inject, Injectable } from '@angular/core';
import { SupabaseService } from '@core/supabase/supabase.service';
import { fetchAllPages } from '@core/data-access/fetch-all-pages';
import type {
  MetricsDashboard,
  MetricsRow,
  MetricsSourceId,
  MetricsWidget,
} from './metrics.models';

function reportingDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

@Injectable({ providedIn: 'root' })
export class MetricsRepository {
  private readonly client = inject(SupabaseService).client;

  listDashboards(): Promise<MetricsDashboard[]> {
    return fetchAllPages((from, to) =>
      this.client
        .from('metrics_dashboards')
        .select('*')
        .order('updated_at', { ascending: false })
        .order('id')
        .range(from, to),
    );
  }

  async createDashboard(title: string): Promise<MetricsDashboard> {
    const { data, error } = await this.client
      .from('metrics_dashboards')
      .insert({ title, widgets: [] })
      .select('*')
      .single();
    if (error) throw error;
    return data;
  }

  async saveDashboard(
    id: string,
    title: string,
    widgets: MetricsWidget[],
  ): Promise<MetricsDashboard> {
    const { data, error } = await this.client
      .from('metrics_dashboards')
      .update({ title, widgets })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return data;
  }

  async deleteDashboard(id: string): Promise<void> {
    const { error } = await this.client.from('metrics_dashboards').delete().eq('id', id);
    if (error) throw error;
  }

  async processNames(): Promise<Map<string, string>> {
    const rows = await fetchAllPages((from, to) =>
      this.client.from('processes').select('id,title').order('id').range(from, to),
    );
    return new Map(rows.map((row) => [row.id, row.title]));
  }

  async sourceRows(source: MetricsSourceId): Promise<MetricsRow[]> {
    switch (source) {
      case 'processes': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('processes')
            .select('id,title,obsolete,impact_score,complexity_score,maturity_level,created_at')
            .order('id')
            .range(from, to),
        );
        return rows.map((row) => ({
          id: row.id,
          entityId: row.id,
          source,
          title: row.title,
          date: reportingDate(row.created_at),
          processId: row.id,
          status: row.obsolete ? 'Obsoleto' : 'Ativo',
          impact_score: row.impact_score,
          complexity_score: row.complexity_score,
          maturity_level: row.maturity_level,
        }));
      }
      case 'indicators': {
        const [indicators, history] = await Promise.all([
          fetchAllPages((from, to) =>
            this.client
              .from('indicators')
              .select('id,title,process_id,current_value,goal_value,updated_at,obsolete')
              .order('id')
              .range(from, to),
          ),
          fetchAllPages((from, to) =>
            this.client
              .from('indicator_history')
              .select('id,indicator_id,value,goal,period_date,period,created_at')
              .order('id')
              .range(from, to),
          ),
        ]);
        const definitions = new Map(
          indicators.filter((item) => !item.obsolete).map((item) => [item.id, item]),
        );
        const withHistory = new Set(history.map((entry) => entry.indicator_id));
        return [
          ...history.flatMap((entry): MetricsRow[] => {
            const indicator = definitions.get(entry.indicator_id);
            return indicator
              ? [
                  {
                    id: entry.id,
                    entityId: indicator.id,
                    source,
                    title: indicator.title,
                    date: reportingDate(
                      entry.period_date ??
                        (/^\d{4}-\d{2}-\d{2}$/.test(entry.period)
                          ? entry.period
                          : entry.created_at),
                    ),
                    processId: indicator.process_id,
                    status: 'Lançado',
                    value: entry.value,
                    goal: entry.goal,
                  },
                ]
              : [];
          }),
          ...[...definitions.values()]
            .filter((item) => !withHistory.has(item.id))
            .map((item): MetricsRow => ({
              id: item.id,
              entityId: item.id,
              source,
              title: item.title,
              date: reportingDate(item.updated_at),
              processId: item.process_id,
              status: 'Sem histórico',
              value: item.current_value,
              goal: item.goal_value,
            })),
        ];
      }
      case 'incidents': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('tickets')
            .select('id,title,process_id,status,created_at')
            .order('id')
            .range(from, to),
        );
        return rows.map((row) => ({
          id: row.id,
          entityId: row.id,
          source,
          title: row.title,
          date: reportingDate(row.created_at),
          processId: row.process_id,
          status: row.status,
        }));
      }
      case 'action_plans': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('action_plans')
            .select('id,title,process_id,status,progress,created_at,active')
            .order('id')
            .range(from, to),
        );
        return rows
          .filter((row) => row.active)
          .map((row) => ({
            id: row.id,
            entityId: row.id,
            source,
            title: row.title,
            date: reportingDate(row.created_at),
            processId: row.process_id,
            status: row.status,
            progress: row.progress,
          }));
      }
      case 'risks': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('risks')
            .select('id,title,process_id,status,risk_score,created_at,is_active')
            .order('id')
            .range(from, to),
        );
        return rows
          .filter((row) => row.is_active)
          .map((row) => ({
            id: row.id,
            entityId: row.id,
            source,
            title: row.title,
            date: reportingDate(row.created_at),
            processId: row.process_id,
            status: row.status,
            risk_score: row.risk_score,
          }));
      }
      case 'audits': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('audits')
            .select('id,title,process_id,status,created_at')
            .order('id')
            .range(from, to),
        );
        return rows.map((row) => ({
          id: row.id,
          entityId: row.id,
          source,
          title: row.title,
          date: reportingDate(row.created_at),
          processId: row.process_id,
          status: row.status,
        }));
      }
      case 'slas': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('slas')
            .select('id,title,supplier_process_id,status,lead_time_hours,created_at')
            .order('id')
            .range(from, to),
        );
        return rows.map((row) => ({
          id: row.id,
          entityId: row.id,
          source,
          title: row.title,
          date: reportingDate(row.created_at),
          processId: row.supplier_process_id,
          status: row.status,
          lead_time: row.lead_time_hours,
        }));
      }
      case 'helpdesk': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('helpdesk_tickets')
            .select('id,title,process_id,status,created_at')
            .order('id')
            .range(from, to),
        );
        return rows.map((row) => ({
          id: row.id,
          entityId: row.id,
          source,
          title: row.title,
          date: reportingDate(row.created_at),
          processId: row.process_id,
          status: row.status,
        }));
      }
      case 'surveys': {
        const [surveys, rows] = await Promise.all([
          fetchAllPages((from, to) =>
            this.client.from('surveys').select('id,title').order('id').range(from, to),
          ),
          fetchAllPages((from, to) =>
            this.client
              .from('survey_responses')
              .select('id,survey_id,process_id,sentiment,review_status,submitted_at')
              .order('id')
              .range(from, to),
          ),
        ]);
        const titles = new Map(surveys.map((survey) => [survey.id, survey.title]));
        return rows.map((row) => ({
          id: row.id,
          entityId: row.survey_id,
          source,
          title: titles.get(row.survey_id) ?? 'Pesquisa indisponível',
          date: reportingDate(row.submitted_at),
          processId: row.process_id,
          status: row.sentiment ?? row.review_status,
        }));
      }
      case 'forms': {
        const [forms, responses] = await Promise.all([
          fetchAllPages((from, to) =>
            this.client
              .from('built_forms')
              .select('id,title,process_id')
              .order('id')
              .range(from, to),
          ),
          fetchAllPages((from, to) =>
            this.client
              .from('built_form_responses')
              .select('id,form_id,submitted_at')
              .order('id')
              .range(from, to),
          ),
        ]);
        const definitions = new Map(forms.map((form) => [form.id, form]));
        return responses.flatMap((response): MetricsRow[] => {
          const form = definitions.get(response.form_id);
          return form
            ? [
                {
                  id: response.id,
                  entityId: form.id,
                  source,
                  title: form.title,
                  date: reportingDate(response.submitted_at),
                  processId: form.process_id,
                  status: 'Respondido',
                },
              ]
            : [];
        });
      }
      case 'education': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('learning_items')
            .select('id,title,kind,published,created_at')
            .order('id')
            .range(from, to),
        );
        return rows.map((row) => ({
          id: row.id,
          entityId: row.id,
          source,
          title: row.title,
          date: reportingDate(row.created_at),
          processId: null,
          status: `${row.kind === 'track' ? 'Trilha' : 'Treinamento'} ${row.published ? 'publicado' : 'rascunho'}`,
        }));
      }
      case 'documents': {
        const rows = await fetchAllPages((from, to) =>
          this.client
            .from('documents')
            .select('id,title,process_id,status,created_at,deleted_at')
            .order('id')
            .range(from, to),
        );
        return rows
          .filter((row) => !row.deleted_at)
          .map((row) => ({
            id: row.id,
            entityId: row.id,
            source,
            title: row.title,
            date: reportingDate(row.created_at),
            processId: row.process_id,
            status: row.status,
          }));
      }
    }
  }
}
