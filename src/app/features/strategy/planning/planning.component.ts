import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import type { StrategicToolSection, StrategicToolType } from '@core/models/database';
import { IconDirective } from '@shared/components/icon/icon.directive';
import { ModalComponent } from '@shared/components/modal/modal.component';
import { SideDrawerComponent } from '@shared/components/side-drawer/side-drawer.component';
import { ToastService } from '@shared/services/toast.service';
import { AlertDialogService } from '@shared/services/alert-dialog.service';
import { errorMessage } from '@shared/utils/error.utils';
import {
  PlanningToolsRepository,
  type PlanningAnalysis,
  type PlanningEntry,
} from '../data-access/planning-tools.repository';

const DEFAULT_SECTIONS: Record<StrategicToolType, StrategicToolSection[]> = {
  swot: [
    { key: 'forcas', label: 'Forças' },
    { key: 'fraquezas', label: 'Fraquezas' },
    { key: 'oportunidades', label: 'Oportunidades' },
    { key: 'ameacas', label: 'Ameaças' },
  ],
  pestel: [
    { key: 'politico', label: 'Político' },
    { key: 'economico', label: 'Econômico' },
    { key: 'social', label: 'Social' },
    { key: 'tecnologico', label: 'Tecnológico' },
    { key: 'ambiental', label: 'Ambiental' },
    { key: 'legal', label: 'Legal' },
  ],
  porter: [
    { key: 'rivalidade', label: 'Rivalidade entre concorrentes' },
    { key: 'novos_entrantes', label: 'Ameaça de novos entrantes' },
    { key: 'fornecedores', label: 'Poder dos fornecedores' },
    { key: 'compradores', label: 'Poder dos compradores' },
    { key: 'substitutos', label: 'Ameaça de substitutos' },
  ],
};

@Component({
  selector: 'app-planning',
  standalone: true,
  imports: [ReactiveFormsModule, IconDirective, ModalComponent, SideDrawerComponent],
  templateUrl: './planning.component.html',
  styleUrl: './planning.component.scss',
})
export class PlanningComponent {
  private readonly repository = inject(PlanningToolsRepository);
  private readonly toast = inject(ToastService);
  private readonly alertDialog = inject(AlertDialogService);
  readonly auth = inject(AuthService);
  readonly tools = [
    {
      type: 'swot' as const,
      label: 'SWOT',
      description: 'Forças, fraquezas, oportunidades e ameaças',
      icon: 'Grid2X2',
    },
    {
      type: 'porter' as const,
      label: '5 Forças de Porter',
      description: 'Competitividade do setor',
      icon: 'Network',
    },
    {
      type: 'pestel' as const,
      label: 'PESTEL',
      description: 'Fatores do ambiente externo',
      icon: 'Globe2',
    },
  ];
  readonly analyses = signal<PlanningAnalysis[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);
  readonly summaryId = signal<string | null>(null);
  readonly summary = computed(
    () => this.analyses().find((analysis) => analysis.id === this.summaryId()) ?? null,
  );
  readonly analysisOpen = signal(false);
  readonly entryOpen = signal(false);
  readonly editingAnalysis = signal<PlanningAnalysis | null>(null);
  readonly editingEntry = signal<PlanningEntry | null>(null);
  readonly entryAnalysis = signal<PlanningAnalysis | null>(null);
  readonly selectedType = signal<StrategicToolType>('swot');
  readonly sections = signal<StrategicToolSection[]>([]);
  readonly newSectionLabel = new FormControl('', { nonNullable: true });
  readonly canManage = computed(
    () => this.auth.canEditPage('dimensoes') && !this.loading() && !this.error(),
  );
  readonly analysisForm = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: Validators.required }),
    period: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
    status: new FormControl('em_construcao', { nonNullable: true }),
    sector: new FormControl('', { nonNullable: true }),
    scope: new FormControl('', { nonNullable: true }),
  });
  readonly entryForm = new FormGroup({
    section: new FormControl('', { nonNullable: true, validators: Validators.required }),
    title: new FormControl('', { nonNullable: true, validators: Validators.required }),
    description: new FormControl('', { nonNullable: true }),
    impact: new FormControl<number | null>(null, [Validators.min(1), Validators.max(5)]),
    probability: new FormControl<number | null>(null, [Validators.min(1), Validators.max(5)]),
    relevance: new FormControl<number | null>(null, [Validators.min(1), Validators.max(5)]),
    observation: new FormControl('', { nonNullable: true }),
    intensity: new FormControl('', { nonNullable: true }),
    key_factors: new FormControl('', { nonNullable: true }),
    implications: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.analyses.set(await this.repository.fetchAll());
    } catch (error) {
      this.error.set(errorMessage(error, 'Erro ao carregar as ferramentas de planejamento.'));
    } finally {
      this.loading.set(false);
    }
  }

  analysesOf(type: StrategicToolType): PlanningAnalysis[] {
    return this.analyses().filter((item) => item.type === type);
  }

  entriesOf(analysis: PlanningAnalysis, section: string): PlanningEntry[] {
    return analysis.items
      .filter((item) => item.section === section)
      .sort((a, b) => a.order_index - b.order_index);
  }

  previewTitles(analysis: PlanningAnalysis, section: string): string {
    const entries = this.entriesOf(analysis, section);
    return (
      entries
        .slice(0, 3)
        .map((entry) => entry.title)
        .join(' · ') + (entries.length > 3 ? '…' : '')
    );
  }

  toolLabel(type: StrategicToolType): string {
    return this.tools.find((tool) => tool.type === type)?.label ?? type;
  }

  statusLabel(status: string): string {
    return (
      { em_construcao: 'Em construção', em_revisao: 'Em revisão', concluida: 'Concluída' }[
        status
      ] ?? status
    );
  }

  openCreate(type: StrategicToolType): void {
    if (!this.canManage()) return;
    this.selectedType.set(type);
    this.editingAnalysis.set(null);
    this.sections.set(DEFAULT_SECTIONS[type].map((section) => ({ ...section })));
    this.analysisForm.reset({
      title: '',
      period: '',
      description: '',
      status: 'em_construcao',
      sector: '',
      scope: '',
    });
    this.analysisOpen.set(true);
  }

  openEdit(analysis: PlanningAnalysis): void {
    if (!this.canManage()) return;
    this.selectedType.set(analysis.type);
    this.editingAnalysis.set(analysis);
    this.sections.set(analysis.sections.map((section) => ({ ...section })));
    this.analysisForm.reset({
      title: analysis.title,
      period: analysis.period ?? '',
      description: analysis.description ?? '',
      status: analysis.status,
      sector: analysis.sector ?? '',
      scope: analysis.scope ?? '',
    });
    this.analysisOpen.set(true);
  }

  updateSectionLabel(key: string, label: string): void {
    this.sections.update((sections) =>
      sections.map((section) => (section.key === key ? { ...section, label } : section)),
    );
  }

  moveSection(key: string, direction: -1 | 1): void {
    this.sections.update((sections) => {
      const current = sections.findIndex((section) => section.key === key);
      const target = current + direction;
      if (current < 0 || target < 0 || target >= sections.length) return sections;
      const next = [...sections];
      [next[current], next[target]] = [next[target], next[current]];
      return next;
    });
  }

  addSection(): void {
    const label = this.newSectionLabel.value.trim();
    if (!label) return;
    const key = `custom_${crypto.randomUUID().replace(/-/g, '')}`;
    this.sections.update((sections) => [...sections, { key, label }]);
    this.newSectionLabel.setValue('');
  }

  removeSection(key: string): void {
    if (this.editingAnalysis()?.items.some((item) => item.section === key)) {
      this.toast.error('Mova ou exclua os itens desta categoria antes de removê-la.');
      return;
    }
    this.sections.update((sections) => sections.filter((section) => section.key !== key));
  }

  async saveAnalysis(): Promise<void> {
    if (!this.canManage() || this.saving() || this.analysisForm.invalid) return;
    const value = this.analysisForm.getRawValue();
    const sections = this.sections().map((section) => ({
      ...section,
      label: section.label.trim(),
    }));
    if (!value.title.trim() || !sections.length || sections.some((section) => !section.label)) {
      this.toast.error('Informe o título e pelo menos uma categoria com nome.');
      return;
    }
    this.saving.set(true);
    try {
      await this.repository.saveAnalysis(this.selectedType(), {
        ...value,
        title: value.title.trim(),
        sections,
        id: this.editingAnalysis()?.id,
      });
      this.analysisOpen.set(false);
      await this.load();
      this.toast.success('Análise salva.');
    } catch (error) {
      this.toast.error(errorMessage(error, 'Erro ao salvar a análise.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteAnalysis(analysis: PlanningAnalysis): Promise<void> {
    if (!this.canManage()) return;
    const confirmed = await this.alertDialog.confirm(
      `A análise “${analysis.title}” e seus itens serão excluídos.`,
      'Excluir análise?',
    );
    if (!confirmed) return;
    try {
      await this.repository.deleteAnalysis(analysis);
      if (this.summaryId() === analysis.id) this.summaryId.set(null);
      await this.load();
      this.toast.success('Análise excluída.');
    } catch (error) {
      this.toast.error(errorMessage(error, 'Erro ao excluir a análise.'));
    }
  }

  openEntry(analysis: PlanningAnalysis, entry?: PlanningEntry, section?: string): void {
    if (!this.canManage()) return;
    this.summaryId.set(null);
    const selected =
      entry ?? this.repository.emptyEntry(analysis.id, section ?? analysis.sections[0]?.key ?? '');
    this.entryAnalysis.set(analysis);
    this.editingEntry.set(entry ?? null);
    this.entryForm.reset({
      section: selected.section,
      title: selected.title,
      description: selected.description,
      impact: selected.impact,
      probability: selected.probability,
      relevance: selected.relevance,
      observation: selected.observation,
      intensity: selected.intensity,
      key_factors: selected.key_factors,
      implications: selected.implications,
    });
    this.entryOpen.set(true);
  }

  async saveEntry(): Promise<void> {
    const analysis = this.entryAnalysis();
    if (!analysis || !this.canManage() || this.saving() || this.entryForm.invalid) return;
    const value = this.entryForm.getRawValue();
    if (!value.title.trim() || !analysis.sections.some((section) => section.key === value.section))
      return;
    this.saving.set(true);
    try {
      await this.repository.saveEntry(analysis.type, {
        ...this.repository.emptyEntry(analysis.id, value.section),
        ...value,
        id: this.editingEntry()?.id ?? '',
        title: value.title.trim(),
        order_index:
          this.editingEntry()?.order_index ??
          Math.max(0, ...analysis.items.map((item) => item.order_index)) + 1,
      });
      this.entryOpen.set(false);
      await this.load();
      this.toast.success('Item salvo.');
    } catch (error) {
      this.toast.error(errorMessage(error, 'Erro ao salvar o item.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteEntry(analysis: PlanningAnalysis, entry: PlanningEntry): Promise<void> {
    if (!this.canManage()) return;
    const confirmed = await this.alertDialog.confirm(
      `O item “${entry.title}” será excluído.`,
      'Excluir item?',
    );
    if (!confirmed) return;
    try {
      await this.repository.deleteEntry(analysis.type, entry.id);
      await this.load();
      this.toast.success('Item excluído.');
    } catch (error) {
      this.toast.error(errorMessage(error, 'Erro ao excluir o item.'));
    }
  }
}
