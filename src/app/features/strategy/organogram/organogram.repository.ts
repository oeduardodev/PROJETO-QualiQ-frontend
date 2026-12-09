import { inject, Injectable } from '@angular/core';
import { SupabaseService } from '@core/supabase/supabase.service';
import { fetchAllPages } from '@core/data-access/fetch-all-pages';
import type { OrganogramNode, OrganogramVersion } from './organogram.models';

@Injectable({ providedIn: 'root' })
export class OrganogramRepository {
  private readonly client = inject(SupabaseService).client;

  fetchAll(): Promise<OrganogramVersion[]> {
    return fetchAllPages((from, to) =>
      this.client
        .from('organization_chart_versions')
        .select('*')
        .order('created_at', { ascending: false })
        .range(from, to),
    );
  }

  async save(value: {
    chart_id: string;
    title: string;
    description: string;
    change_note: string;
    nodes: OrganogramNode[];
  }): Promise<OrganogramVersion> {
    const { data, error } = await this.client
      .from('organization_chart_versions')
      .insert(value)
      .select('*')
      .single();
    if (error) throw error;
    return data;
  }
}
