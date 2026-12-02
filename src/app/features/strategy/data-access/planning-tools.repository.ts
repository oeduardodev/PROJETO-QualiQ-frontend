import { inject, Injectable } from '@angular/core';
import { SupabaseService } from '@core/supabase/supabase.service';
import { fetchAllPages } from '@core/data-access/fetch-all-pages';
import type {
  PestelItem,
  PorterItem,
  StrategicAnalysis,
  StrategicToolSection,
  StrategicToolType,
  SwotItem,
} from '@core/models/database';

export interface PlanningEntry {
  id: string;
  analysis_id: string;
  section: string;
  title: string;
  description: string;
  impact: number | null;
  probability: number | null;
  relevance: number | null;
  observation: string;
  intensity: string;
  key_factors: string;
  implications: string;
  order_index: number;
}

export interface PlanningAnalysis extends StrategicAnalysis {
  type: StrategicToolType;
  items: PlanningEntry[];
}

@Injectable({ providedIn: 'root' })
export class PlanningToolsRepository {
  private readonly client = inject(SupabaseService).client;

  async fetchAll(): Promise<PlanningAnalysis[]> {
    const [swot, swotItems, pestel, pestelItems, porter, porterItems] = await Promise.all([
      fetchAllPages((from, to) =>
        this.client.from('swot_analyses').select('*').order('order_index').range(from, to),
      ),
      fetchAllPages((from, to) =>
        this.client.from('swot_items').select('*').order('order_index').range(from, to),
      ),
      fetchAllPages((from, to) =>
        this.client.from('pestel_analyses').select('*').order('order_index').range(from, to),
      ),
      fetchAllPages((from, to) =>
        this.client.from('pestel_items').select('*').order('order_index').range(from, to),
      ),
      fetchAllPages((from, to) =>
        this.client.from('porter_analyses').select('*').order('order_index').range(from, to),
      ),
      fetchAllPages((from, to) =>
        this.client.from('porter_forces').select('*').order('order_index').range(from, to),
      ),
    ]);
    return [
      ...swot.map((analysis) =>
        this.withItems(
          analysis,
          'swot',
          swotItems
            .filter((item) => item.analysis_id === analysis.id)
            .map((item) => this.swotEntry(item)),
        ),
      ),
      ...pestel.map((analysis) =>
        this.withItems(
          analysis,
          'pestel',
          pestelItems
            .filter((item) => item.analysis_id === analysis.id)
            .map((item) => this.pestelEntry(item)),
        ),
      ),
      ...porter.map((analysis) =>
        this.withItems(
          analysis,
          'porter',
          porterItems
            .filter((item) => item.analysis_id === analysis.id)
            .map((item) => this.porterEntry(item)),
        ),
      ),
    ].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0) || a.title.localeCompare(b.title));
  }

  async saveAnalysis(
    type: StrategicToolType,
    value: {
      id?: string;
      title: string;
      period: string;
      description: string;
      status: string;
      sections: StrategicToolSection[];
      sector: string;
      scope: string;
    },
  ): Promise<void> {
    const common = {
      title: value.title,
      period: value.period || null,
      description: value.description || null,
      status: value.status,
      sections: value.sections,
    };
    if (type === 'swot') {
      const result = value.id
        ? await this.client.from('swot_analyses').update(common).eq('id', value.id)
        : await this.client.from('swot_analyses').insert(common);
      if (result.error) throw result.error;
    } else if (type === 'pestel') {
      const result = value.id
        ? await this.client.from('pestel_analyses').update(common).eq('id', value.id)
        : await this.client.from('pestel_analyses').insert(common);
      if (result.error) throw result.error;
    } else {
      const payload = { ...common, sector: value.sector || null, scope: value.scope || null };
      const result = value.id
        ? await this.client.from('porter_analyses').update(payload).eq('id', value.id)
        : await this.client.from('porter_analyses').insert(payload);
      if (result.error) throw result.error;
    }
  }

  async deleteAnalysis(analysis: PlanningAnalysis): Promise<void> {
    const result =
      analysis.type === 'swot'
        ? await this.client.from('swot_analyses').delete().eq('id', analysis.id)
        : analysis.type === 'pestel'
          ? await this.client.from('pestel_analyses').delete().eq('id', analysis.id)
          : await this.client.from('porter_analyses').delete().eq('id', analysis.id);
    if (result.error) throw result.error;
  }

  async saveEntry(type: StrategicToolType, entry: PlanningEntry): Promise<void> {
    const common = {
      analysis_id: entry.analysis_id,
      title: entry.title,
      description: entry.description || null,
      order_index: entry.order_index,
    };
    if (type === 'swot') {
      const payload = { ...common, quadrant: entry.section };
      const result = entry.id
        ? await this.client.from('swot_items').update(payload).eq('id', entry.id)
        : await this.client.from('swot_items').insert(payload);
      if (result.error) throw result.error;
    } else if (type === 'pestel') {
      const payload = {
        ...common,
        dimension: entry.section,
        impact: entry.impact,
        probability: entry.probability,
        relevance: entry.relevance,
        observation: entry.observation || null,
      };
      const result = entry.id
        ? await this.client.from('pestel_items').update(payload).eq('id', entry.id)
        : await this.client.from('pestel_items').insert(payload);
      if (result.error) throw result.error;
    } else {
      const payload = {
        ...common,
        force: entry.section,
        intensity: entry.intensity || null,
        key_factors: entry.key_factors || null,
        implications: entry.implications || null,
      };
      const result = entry.id
        ? await this.client.from('porter_forces').update(payload).eq('id', entry.id)
        : await this.client.from('porter_forces').insert(payload);
      if (result.error) throw result.error;
    }
  }

  async deleteEntry(type: StrategicToolType, id: string): Promise<void> {
    const result =
      type === 'swot'
        ? await this.client.from('swot_items').delete().eq('id', id)
        : type === 'pestel'
          ? await this.client.from('pestel_items').delete().eq('id', id)
          : await this.client.from('porter_forces').delete().eq('id', id);
    if (result.error) throw result.error;
  }

  private withItems(
    analysis: StrategicAnalysis,
    type: StrategicToolType,
    items: PlanningEntry[],
  ): PlanningAnalysis {
    return {
      ...analysis,
      type,
      sections: Array.isArray(analysis.sections) ? analysis.sections : [],
      items,
    };
  }

  private swotEntry(item: SwotItem): PlanningEntry {
    return {
      ...this.emptyEntry(item.analysis_id, item.quadrant),
      id: item.id,
      title: item.title,
      description: item.description ?? '',
      order_index: item.order_index ?? 0,
    };
  }

  private pestelEntry(item: PestelItem): PlanningEntry {
    return {
      ...this.emptyEntry(item.analysis_id, item.dimension),
      id: item.id,
      title: item.title,
      description: item.description ?? '',
      impact: item.impact,
      probability: item.probability,
      relevance: item.relevance,
      observation: item.observation ?? '',
      order_index: item.order_index ?? 0,
    };
  }

  private porterEntry(item: PorterItem): PlanningEntry {
    return {
      ...this.emptyEntry(item.analysis_id, item.force),
      id: item.id,
      title: item.title,
      description: item.description ?? '',
      intensity: item.intensity ?? '',
      key_factors: item.key_factors ?? '',
      implications: item.implications ?? '',
      order_index: item.order_index ?? 0,
    };
  }

  emptyEntry(analysisId: string, section: string): PlanningEntry {
    return {
      id: '',
      analysis_id: analysisId,
      section,
      title: '',
      description: '',
      impact: null,
      probability: null,
      relevance: null,
      observation: '',
      intensity: '',
      key_factors: '',
      implications: '',
      order_index: 0,
    };
  }
}
