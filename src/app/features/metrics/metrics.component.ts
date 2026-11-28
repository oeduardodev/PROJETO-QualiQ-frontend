import {
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { ToastService } from '@shared/services/toast.service';
import { errorMessage } from '@shared/utils/error.utils';
import { trapTabKey } from '@shared/utils/focus-trap.utils';
import { MetricsRepository } from './metrics.repository';
import { OverflowMarqueeDirective } from './overflow-marquee.directive';
import {
  availableMeasures,
  filterMetricsRows,
  GROUP_LABELS,
  MEASURE_LABELS,
  METRICS_SOURCES,
  metricValue,
  metricsBuckets,
  sanitizeWidgets,
  type MetricsBucket,
  type MetricsDashboard,
  type MetricsGroup,
  type MetricsRow,
  type MetricsSourceId,
  type MetricsView,
  type MetricsWidget,
} from './metrics.models';

const VIEW_OPTIONS: { id: MetricsView; label: string }[] = [
  { id: 'card', label: 'Card' },
  { id: 'bar', label: 'Barras' },
  { id: 'line', label: 'Linha' },
  { id: 'donut', label: 'Rosca' },
  { id: 'table', label: 'Tabela' },
];
const GROUP_OPTIONS: { id: MetricsGroup; label: string }[] = [
  { id: 'month', label: 'Mês' },
  { id: 'process', label: 'Processo' },
  { id: 'status', label: 'Situação' },
  { id: 'source', label: 'Fonte' },
  { id: 'none', label: 'Registros' },
];
const COLORS = ['#2563eb', '#1e40af', '#ff6969', '#f5ba35', '#64748b', '#7c70d6', '#60a5fa'];

@Component({
  selector: 'app-metrics',
  host: { class: 'metrics-report' },
  standalone: true,
  imports: [FormsModule, OverflowMarqueeDirective],
  templateUrl: './metrics.component.html',
  styleUrl: './metrics.component.scss',
})
export class MetricsComponent {
  @ViewChild('newDashboardInput') newDashboardInput?: ElementRef<HTMLInputElement>;
  @ViewChild('addDashboardButton') addDashboardButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('createDrawer') createDrawer?: ElementRef<HTMLElement>;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly repository = inject(MetricsRepository);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly sources = METRICS_SOURCES;
  readonly views = VIEW_OPTIONS;
  readonly groups = GROUP_OPTIONS;
  readonly measureLabels = MEASURE_LABELS;
  readonly groupLabels = GROUP_LABELS;
  readonly colors = COLORS;
  readonly metricValue = metricValue;
  readonly dashboards = signal<MetricsDashboard[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly title = signal('');
  readonly widgets = signal<MetricsWidget[]>([]);
  readonly dirty = signal(false);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly newTitle = signal('');
  readonly createOpen = signal(false);
  readonly creating = signal(false);
  readonly editor = signal<MetricsWidget | null>(null);
  readonly editing = signal(false);
  readonly presentation = signal(false);
  readonly filtersOpen = signal(false);
  readonly draggedWidget = signal<string | null>(null);
  readonly dropTarget = signal<{ id: string; after: boolean } | null>(null);
  readonly resizingWidget = signal<string | null>(null);
  readonly recordSearch = signal('');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly globalProcess = signal('');
  readonly globalSource = signal<MetricsSourceId | ''>('');
  readonly globalStatus = signal('');
  readonly globalRecordQuery = signal('');
  readonly data = signal<Partial<Record<MetricsSourceId, MetricsRow[]>>>({});
  readonly loadingSources = signal<MetricsSourceId[]>([]);
  readonly sourceErrors = signal<Partial<Record<MetricsSourceId, string>>>({});
  readonly processNames = signal<ReadonlyMap<string, string>>(new Map());
  private draggedId: string | null = null;
  private resizeStart: {
    id: string;
    x: number;
    y: number;
    columns: number;
    rows: number;
    columnStep: number;
    rowStep: number;
  } | null = null;
  private accessFingerprint = '';
  private dataGeneration = 0;

  readonly allowedSources = computed(() =>
    this.sources.filter(
      (item) =>
        this.auth.hasModuleAccess(item.module) &&
        (item.id !== 'surveys' || this.auth.canEditPage('pesquisas/painel')),
    ),
  );
  readonly allowedIds = computed(() => new Set(this.allowedSources().map((item) => item.id)));
  readonly canCustomize = computed(() => this.auth.canEditPage('metricas'));
  readonly visibleWidgets = computed(() => sanitizeWidgets(this.widgets(), this.allowedIds()));
  readonly displayWidgets = computed(() => {
    const widgets = this.visibleWidgets();
    const draft = this.editor();
    if (!draft) return widgets;
    const preview = sanitizeWidgets([draft], this.allowedIds())[0];
    if (!preview) return widgets;
    return widgets.some((item) => item.id === preview.id)
      ? widgets.map((item) => (item.id === preview.id ? preview : item))
      : [...widgets, preview];
  });
  readonly sourceOptions = computed(() => {
    const used = new Set(this.displayWidgets().flatMap((widget) => widget.sources));
    return this.allowedSources().filter((source) => used.has(source.id));
  });
  readonly statusOptions = computed(() => {
    const source = this.globalSource();
    if (!source) return [];
    return [...new Set((this.data()[source] ?? []).map((row) => row.status).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, 'pt-BR'),
    );
  });
  readonly hasActiveFilters = computed(
    () =>
      !!(
        this.fromDate() ||
        this.toDate() ||
        this.globalProcess() ||
        this.globalSource() ||
        this.globalStatus() ||
        this.globalRecordQuery().trim()
      ),
  );
  readonly processOptions = computed(() => {
    const ids = new Set(
      Object.values(this.data())
        .flatMap((rows) => rows ?? [])
        .map((row) => row.processId)
        .filter((id): id is string => !!id),
    );
    return [...ids]
      .map((id) => ({ id, label: this.processLabel(id) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });
  readonly editorMeasures = computed(() => availableMeasures(this.editor()?.sources ?? []));
  readonly editorStatuses = computed(() => {
    const selected = this.editor()?.sources ?? [];
    return [
      ...new Set(selected.flatMap((source) => this.data()[source] ?? []).map((row) => row.status)),
    ].sort();
  });
  readonly editorRecords = computed(() => {
    const selected = this.editor()?.sources ?? [];
    const records = new Map<string, string>();
    for (const row of selected.flatMap((source) => this.data()[source] ?? [])) {
      records.set(`${row.source}:${row.entityId}`, row.title);
    }
    const query = this.recordSearch().trim().toLocaleLowerCase('pt-BR');
    return [...records.entries()]
      .map(([id, title]) => ({ id, title }))
      .filter((item) => !query || item.title.toLocaleLowerCase('pt-BR').includes(query))
      .sort((a, b) => a.title.localeCompare(b.title));
  });
  readonly shownEditorRecords = computed(() => {
    const selected = new Set(this.editor()?.recordIds ?? []);
    const records = this.editorRecords();
    return [
      ...records.filter((item) => selected.has(item.id)),
      ...records.filter((item) => !selected.has(item.id)).slice(0, 60),
    ];
  });
  readonly widgetData = computed(() => {
    const data = this.data();
    const filters = {
      from: this.fromDate(),
      to: this.toDate(),
      processId: this.globalProcess(),
      sourceId: this.globalSource(),
      status: this.globalStatus(),
      recordQuery: this.globalRecordQuery(),
    };
    const names = this.processNames();
    const allowed = this.allowedIds();
    const result = new Map<
      string,
      { rows: MetricsRow[]; buckets: MetricsBucket[]; total: number; max: number }
    >();
    for (const widget of this.displayWidgets()) {
      const rows = filterMetricsRows(
        widget.sources.filter((id) => allowed.has(id)).flatMap((id) => data[id] ?? []),
        filters,
      ).filter(
        (row) =>
          (!widget.processId || row.processId === widget.processId) &&
          (!widget.status || row.status === widget.status) &&
          (!widget.recordIds.length || widget.recordIds.includes(`${row.source}:${row.entityId}`)),
      );
      const buckets = metricsBuckets(rows, widget, names);
      const values = rows
        .map((row) => metricValue(row, widget.measure))
        .filter((value): value is number => value !== null);
      const sum = values.reduce((total, value) => total + value, 0);
      const total =
        widget.measure !== 'count' && widget.aggregation === 'average' && values.length
          ? sum / values.length
          : sum;
      result.set(widget.id, {
        rows,
        buckets,
        total,
        max: Math.max(1, ...buckets.map((bucket) => bucket.value)),
      });
    }
    return result;
  });

  constructor() {
    effect(() => {
      const profile = this.auth.profile();
      const fingerprint = JSON.stringify([
        profile?.id,
        profile?.module_access,
        profile?.edit_access,
        profile?.category_id,
        profile?.process_ids,
        this.auth.establishmentStatus(),
        this.auth.enabledAdditionalModules(),
      ]);
      if (fingerprint === this.accessFingerprint) return;
      this.accessFingerprint = fingerprint;
      untracked(() => {
        const generation = ++this.dataGeneration;
        this.data.set({});
        this.loadingSources.set([]);
        this.sourceErrors.set({});
        this.processNames.set(new Map());
        if (this.globalSource() && !this.allowedIds().has(this.globalSource() as MetricsSourceId)) {
          this.setGlobalSource('');
        }
        if (!this.canCustomize()) {
          this.editor.set(null);
          this.createOpen.set(false);
        }
        void this.ensureSources(this.visibleWidgets().flatMap((widget) => widget.sources));
        if (this.auth.hasModuleAccess('processes')) void this.loadProcessNames(generation);
      });
    });
    void this.load();
  }

  private async loadProcessNames(generation: number): Promise<void> {
    try {
      const names = await this.repository.processNames();
      if (generation === this.dataGeneration && this.auth.hasModuleAccess('processes'))
        this.processNames.set(names);
    } catch {
      /* Process labels are optional; source data remains available. */
    }
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const dashboards = await this.repository.listDashboards();
      this.dashboards.set(dashboards);
      this.select(dashboards[0]?.id ?? null);
      if (this.auth.hasModuleAccess('processes')) void this.loadProcessNames(this.dataGeneration);
    } catch (error) {
      this.error.set(
        errorMessage(
          error,
          'Não foi possível carregar os painéis. Verifique se a migração do módulo Métricas foi aplicada.',
        ),
      );
    } finally {
      this.loading.set(false);
    }
  }

  select(id: string | null): void {
    if (
      (this.dirty() || this.editor()) &&
      id !== this.selectedId() &&
      !window.confirm('Descartar as alterações não salvas deste painel?')
    )
      return;
    if (id !== this.selectedId()) {
      this.globalSource.set('');
      this.globalStatus.set('');
      this.globalRecordQuery.set('');
    }
    const dashboard = this.dashboards().find((item) => item.id === id);
    this.selectedId.set(dashboard?.id ?? null);
    this.title.set(dashboard?.title ?? '');
    this.widgets.set(sanitizeWidgets(dashboard?.widgets, this.allowedIds()));
    this.dirty.set(false);
    this.editor.set(null);
    void this.ensureSources(this.widgets().flatMap((widget) => widget.sources));
  }

  setGlobalSource(source: MetricsSourceId | ''): void {
    if (source && !this.sourceOptions().some((item) => item.id === source)) return;
    this.globalSource.set(source);
    this.globalStatus.set('');
  }

  clearFilters(): void {
    this.fromDate.set('');
    this.toDate.set('');
    this.globalProcess.set('');
    this.setGlobalSource('');
    this.globalRecordQuery.set('');
  }

  formatFilterDate(value: string): string {
    const [year, month, day] = value.split('-');
    return day && month && year ? `${day}/${month}/${year}` : value;
  }

  onTabKeyDown(event: KeyboardEvent, index: number): void {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!direction || !this.dashboards().length) return;
    event.preventDefault();
    const next = (index + direction + this.dashboards().length) % this.dashboards().length;
    const id = this.dashboards()[next].id;
    this.select(id);
    if (this.selectedId() === id) {
      const tabs = (this.host.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.report-tab',
      );
      tabs[next]?.focus();
    }
  }

  openCreate(): void {
    if (!this.canCustomize()) return;
    this.createOpen.set(true);
    requestAnimationFrame(() => this.newDashboardInput?.nativeElement.focus());
  }

  closeCreate(): void {
    if (this.creating()) return;
    this.createOpen.set(false);
    this.newTitle.set('');
    requestAnimationFrame(() => this.addDashboardButton?.nativeElement.focus());
  }

  onCreateDrawerTab(event: KeyboardEvent): void {
    if (this.createDrawer) trapTabKey(event, this.createDrawer.nativeElement);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.createOpen()) this.closeCreate();
  }

  async create(): Promise<void> {
    const title = this.newTitle().trim();
    if (
      !this.createOpen() ||
      !this.canCustomize() ||
      title.length < 2 ||
      title.length > 100 ||
      this.creating()
    )
      return;
    if (
      (this.dirty() || this.editor()) &&
      !window.confirm('Descartar as alterações não salvas deste painel?')
    )
      return;
    this.creating.set(true);
    try {
      const dashboard = await this.repository.createDashboard(title);
      this.dashboards.update((items) => [...items, dashboard]);
      this.newTitle.set('');
      this.createOpen.set(false);
      this.dirty.set(false);
      this.editor.set(null);
      this.select(dashboard.id);
      this.editing.set(true);
      this.toast.success('Painel criado');
      requestAnimationFrame(() => {
        const tabs = (this.host.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '.report-tab',
        );
        tabs[tabs.length - 1]?.focus();
      });
    } catch (error) {
      this.toast.error(errorMessage(error, 'Não foi possível criar o painel.'));
    } finally {
      this.creating.set(false);
    }
  }

  async save(): Promise<void> {
    const id = this.selectedId();
    const title = this.title().trim();
    if (!this.canCustomize() || !id || title.length < 2 || title.length > 100 || this.saving())
      return;
    this.saving.set(true);
    const originalWidgets = this.widgets();
    const widgets = this.visibleWidgets();
    try {
      const dashboard = await this.repository.saveDashboard(id, title, widgets);
      this.dashboards.update((items) => items.map((item) => (item.id === id ? dashboard : item)));
      if (this.title() === title && this.widgets() === originalWidgets) {
        this.widgets.set(sanitizeWidgets(dashboard.widgets, this.allowedIds()));
        this.dirty.set(false);
      }
      this.toast.success('Painel salvo');
    } catch (error) {
      this.toast.error(errorMessage(error, 'Não foi possível salvar o painel.'));
    } finally {
      this.saving.set(false);
    }
  }

  async removeDashboard(): Promise<void> {
    const id = this.selectedId();
    if (
      !this.canCustomize() ||
      !id ||
      !window.confirm('Excluir este painel e todos os seus blocos?')
    )
      return;
    try {
      await this.repository.deleteDashboard(id);
      this.dirty.set(false);
      this.dashboards.update((items) => items.filter((item) => item.id !== id));
      this.select(this.dashboards()[0]?.id ?? null);
      this.toast.success('Painel excluído');
    } catch (error) {
      this.toast.error(errorMessage(error, 'Não foi possível excluir o painel.'));
    }
  }

  markDirty(): void {
    this.dirty.set(true);
  }

  async toggleEditing(): Promise<void> {
    if (!this.canCustomize()) return;
    if (this.editing()) {
      if (this.editor()) {
        if (!this.editor()?.title.trim()) {
          this.toast.error('Dê um título ao bloco ou cancele a edição dele.');
          return;
        }
        this.applyEditor();
      }
      if (this.dirty()) {
        await this.save();
        if (this.dirty()) return;
      }
      this.editor.set(null);
      this.editing.set(false);
    } else {
      this.editing.set(true);
    }
  }

  async togglePresentation(): Promise<void> {
    if (this.presentation()) {
      this.presentation.set(false);
      if (document.fullscreenElement === this.host.nativeElement) {
        await document.exitFullscreen().catch(() => undefined);
      }
    } else {
      this.presentation.set(true);
      await this.host.nativeElement.requestFullscreen?.().catch(() => undefined);
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    if (!document.fullscreenElement) this.presentation.set(false);
  }

  widgetColumns(widget: MetricsWidget): number {
    return widget.columns ?? widget.width * 4;
  }

  widgetRows(widget: MetricsWidget): number {
    return widget.rows ?? (widget.view === 'table' ? 9 : widget.view === 'line' ? 7 : 6);
  }

  openEditor(widget?: MetricsWidget): void {
    if (!this.canCustomize()) return;
    this.editing.set(true);
    const source = this.allowedSources()[0]?.id;
    if (!source) return;
    this.recordSearch.set('');
    this.editor.set(
      widget
        ? { ...widget, sources: [...widget.sources], recordIds: [...widget.recordIds] }
        : {
            id: crypto.randomUUID(),
            title: '',
            view: 'card',
            sources: [source],
            measure: 'count',
            aggregation: 'sum',
            groupBy: 'month',
            width: 1,
            columns: 4,
            rows: 6,
            processId: '',
            status: '',
            recordIds: [],
          },
    );
    void this.ensureSources(this.editor()?.sources ?? []);
    requestAnimationFrame(() => {
      (this.host.nativeElement as HTMLElement)
        .querySelector('.preview-widget')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  patchEditor(patch: Partial<MetricsWidget>): void {
    const current = this.editor();
    if (!current) return;
    const next = { ...current, ...patch };
    if (!availableMeasures(next.sources).includes(next.measure)) next.measure = 'count';
    if (next.view === 'card') next.groupBy = 'none';
    else if (next.groupBy === 'none' && next.view !== 'table') next.groupBy = 'month';
    this.editor.set(next);
  }

  setEditorWidth(value: string | number): void {
    const width = Number(value);
    if (width === 1 || width === 2 || width === 3) this.patchEditor({ width, columns: width * 4 });
  }

  setEditorRows(value: string | number): void {
    const rows = Number(value);
    if (Number.isInteger(rows) && rows >= 4 && rows <= 18) this.patchEditor({ rows });
  }

  isEditing(id: string): boolean {
    return this.widgets().some((item) => item.id === id);
  }

  toggleSource(id: MetricsSourceId): void {
    const current = this.editor();
    if (!current) return;
    const sources = current.sources.includes(id)
      ? current.sources.filter((item) => item !== id)
      : [...current.sources, id];
    if (!sources.length) return;
    this.patchEditor({ sources, status: '', recordIds: [] });
    void this.ensureSources(sources);
  }

  toggleRecord(id: string): void {
    const current = this.editor();
    if (!current) return;
    const recordIds = current.recordIds.includes(id)
      ? current.recordIds.filter((item) => item !== id)
      : [...current.recordIds, id];
    if (recordIds.length <= 100) this.patchEditor({ recordIds });
  }

  applyEditor(): void {
    const editor = this.editor();
    if (!this.canCustomize() || !editor || !editor.title.trim() || !editor.sources.length) return;
    const widget = sanitizeWidgets(
      [{ ...editor, title: editor.title.trim() }],
      this.allowedIds(),
    )[0];
    if (!widget) return;
    this.widgets.update((items) =>
      items.some((item) => item.id === widget.id)
        ? items.map((item) => (item.id === widget.id ? widget : item))
        : [...items, widget],
    );
    this.dirty.set(true);
    this.editor.set(null);
    if (
      this.globalSource() &&
      !this.sourceOptions().some((item) => item.id === this.globalSource())
    ) {
      this.setGlobalSource('');
    }
  }

  removeWidget(id: string): void {
    if (!this.canCustomize()) return;
    if (this.editor()?.id === id) this.editor.set(null);
    if (!this.widgets().some((item) => item.id === id)) return;
    this.widgets.update((items) => items.filter((item) => item.id !== id));
    this.dirty.set(true);
    if (
      this.globalSource() &&
      !this.sourceOptions().some((item) => item.id === this.globalSource())
    ) {
      this.setGlobalSource('');
    }
  }

  moveWidget(id: string, direction: -1 | 1): void {
    if (!this.canCustomize()) return;
    const widgets = [...this.widgets()];
    const index = widgets.findIndex((item) => item.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= widgets.length) return;
    [widgets[index], widgets[target]] = [widgets[target], widgets[index]];
    this.widgets.set(widgets);
    this.dirty.set(true);
  }

  dragStart(event: DragEvent, id: string): void {
    if (!this.canCustomize() || !this.editing()) return;
    this.draggedId = id;
    this.draggedWidget.set(id);
    event.dataTransfer?.setData('text/plain', id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  dragOver(event: DragEvent, targetId: string): void {
    event.preventDefault();
    if (!this.draggedId || this.draggedId === targetId) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const after = event.clientX > rect.left + rect.width / 2;
    this.dropTarget.set({ id: targetId, after });
    const widgets = [...this.widgets()];
    const sourceIndex = widgets.findIndex((item) => item.id === this.draggedId);
    const targetIndex = widgets.findIndex((item) => item.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    let insertion = targetIndex + (after ? 1 : 0);
    widgets.splice(sourceIndex, 1);
    if (sourceIndex < insertion) insertion--;
    if (sourceIndex === insertion) return;
    widgets.splice(insertion, 0, this.widgets()[sourceIndex]);
    this.widgets.set(widgets);
    this.dirty.set(true);
  }

  drop(event: DragEvent): void {
    event.preventDefault();
    this.dragEnd();
  }

  dragEnd(): void {
    this.draggedId = null;
    this.draggedWidget.set(null);
    this.dropTarget.set(null);
  }

  startResize(event: PointerEvent, widget: MetricsWidget): void {
    if (!this.editing() || !this.canCustomize()) return;
    event.preventDefault();
    event.stopPropagation();
    const grid = (event.currentTarget as HTMLElement).closest('.widget-grid') as HTMLElement | null;
    if (!grid) return;
    const styles = getComputedStyle(grid);
    const gap = parseFloat(styles.columnGap) || 12;
    const rowHeight = parseFloat(styles.gridAutoRows) || 42;
    this.resizeStart = {
      id: widget.id,
      x: event.clientX,
      y: event.clientY,
      columns: this.widgetColumns(widget),
      rows: this.widgetRows(widget),
      columnStep: (grid.clientWidth + gap) / 12,
      rowStep: rowHeight + (parseFloat(styles.rowGap) || 12),
    };
    this.resizingWidget.set(widget.id);
  }

  @HostListener('document:pointermove', ['$event'])
  onPointerMove(event: PointerEvent): void {
    const start = this.resizeStart;
    if (!start) return;
    const columns = Math.max(
      3,
      Math.min(12, start.columns + Math.round((event.clientX - start.x) / start.columnStep)),
    );
    const rows = Math.max(
      4,
      Math.min(18, start.rows + Math.round((event.clientY - start.y) / start.rowStep)),
    );
    const current = this.displayWidgets().find((item) => item.id === start.id);
    if (!current || (this.widgetColumns(current) === columns && this.widgetRows(current) === rows))
      return;
    const patch = {
      columns,
      rows,
      width: (columns <= 4 ? 1 : columns <= 8 ? 2 : 3) as MetricsWidget['width'],
    };
    if (this.editor()?.id === start.id) this.patchEditor(patch);
    else {
      this.widgets.update((items) =>
        items.map((item) => (item.id === start.id ? { ...item, ...patch } : item)),
      );
      this.dirty.set(true);
    }
  }

  @HostListener('document:pointerup')
  @HostListener('document:pointercancel')
  @HostListener('window:blur')
  stopResize(): void {
    this.resizeStart = null;
    this.resizingWidget.set(null);
  }

  async ensureSources(ids: MetricsSourceId[]): Promise<void> {
    const generation = this.dataGeneration;
    const required = [...new Set(ids)].filter(
      (id) => this.allowedIds().has(id) && !this.data()[id] && !this.loadingSources().includes(id),
    );
    if (!required.length) return;
    this.loadingSources.update((items) => [...items, ...required]);
    await Promise.all(
      required.map(async (id) => {
        try {
          const rows = await this.repository.sourceRows(id);
          if (generation === this.dataGeneration && this.allowedIds().has(id)) {
            this.data.update((items) => ({ ...items, [id]: rows }));
            this.sourceErrors.update((items) => ({ ...items, [id]: undefined }));
          }
        } catch (error) {
          if (generation === this.dataGeneration)
            this.sourceErrors.update((items) => ({
              ...items,
              [id]: errorMessage(error, 'Falha ao carregar fonte'),
            }));
        } finally {
          if (generation === this.dataGeneration)
            this.loadingSources.update((items) => items.filter((item) => item !== id));
        }
      }),
    );
  }

  refresh(): void {
    const generation = ++this.dataGeneration;
    this.data.set({});
    this.loadingSources.set([]);
    this.sourceErrors.set({});
    if (this.auth.hasModuleAccess('processes')) void this.loadProcessNames(generation);
    void this.ensureSources(this.widgets().flatMap((widget) => widget.sources));
  }

  rowsFor(widget: MetricsWidget): MetricsRow[] {
    return this.widgetData().get(widget.id)?.rows ?? [];
  }

  bucketsFor(widget: MetricsWidget): MetricsBucket[] {
    return this.widgetData().get(widget.id)?.buckets ?? [];
  }

  chartBuckets(widget: MetricsWidget, limit: number): MetricsBucket[] {
    const buckets = this.bucketsFor(widget);
    return widget.groupBy === 'month' ? buckets.slice(-limit) : buckets.slice(0, limit);
  }

  donutBuckets(widget: MetricsWidget): MetricsBucket[] {
    const sorted = [...this.bucketsFor(widget)]
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
    if (sorted.length <= 7) return sorted;
    const other = sorted.slice(6).reduce((sum, item) => sum + item.value, 0);
    return [
      ...sorted.slice(0, 6),
      {
        key: 'other',
        label: 'Outros',
        value: other,
        count: sorted.slice(6).reduce((sum, item) => sum + item.count, 0),
      },
    ];
  }

  tableRows(widget: MetricsWidget): MetricsRow[] {
    return this.rowsFor(widget)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 100);
  }

  totalFor(widget: MetricsWidget): number {
    return this.widgetData().get(widget.id)?.total ?? 0;
  }

  countFor(widget: MetricsWidget): number {
    return this.bucketsFor(widget).reduce((count, bucket) => count + bucket.count, 0);
  }

  maxFor(widget: MetricsWidget): number {
    return this.widgetData().get(widget.id)?.max ?? 1;
  }

  linePoints(widget: MetricsWidget): string {
    const buckets = this.chartBuckets(widget, 24);
    const max = this.maxFor(widget);
    return buckets
      .map(
        (item, index) =>
          `${24 + (index * 552) / Math.max(1, buckets.length - 1)},${174 - (Math.max(0, item.value) * 144) / max}`,
      )
      .join(' ');
  }

  donutBackground(widget: MetricsWidget): string {
    const buckets = this.donutBuckets(widget);
    const total = buckets.reduce((sum, item) => sum + item.value, 0);
    if (!total) return '#e2e8f0';
    let cursor = 0;
    return `conic-gradient(${buckets
      .map((item, index) => {
        const start = cursor;
        cursor += (item.value * 100) / total;
        return `${COLORS[index]} ${start}% ${cursor}%`;
      })
      .join(', ')})`;
  }

  color(index: number): string {
    return COLORS[index % COLORS.length];
  }

  processLabel(id: string | null): string {
    return id ? (this.processNames().get(id) ?? `Processo ${id.slice(0, 8)}`) : 'Sem processo';
  }

  sourceLabel(id: MetricsSourceId | ''): string {
    return METRICS_SOURCES.find((item) => item.id === id)?.label ?? id;
  }

  format(value: number): string {
    return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value);
  }

  widgetLoading(widget: MetricsWidget): boolean {
    return widget.sources.some((id) => this.loadingSources().includes(id));
  }

  widgetError(widget: MetricsWidget): string | null {
    return (
      widget.sources.map((id) => this.sourceErrors()[id]).find((item): item is string => !!item) ??
      null
    );
  }
}
