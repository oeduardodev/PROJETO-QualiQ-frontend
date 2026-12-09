import { NgTemplateOutlet, DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import { IconDirective } from '@shared/components/icon/icon.directive';
import { SideDrawerComponent } from '@shared/components/side-drawer/side-drawer.component';
import { AlertDialogService } from '@shared/services/alert-dialog.service';
import { ToastService } from '@shared/services/toast.service';
import { errorMessage } from '@shared/utils/error.utils';
import { OrganogramRepository } from './organogram.repository';
import {
  buildOrganogram,
  isDescendant,
  withoutSubtree,
  type OrganogramNode,
  type OrganogramVersion,
} from './organogram.models';

interface DraftChart {
  chart_id: string;
  title: string;
  description: string;
  nodes: OrganogramNode[];
}

const NODE_COLORS = ['#168a7a', '#346b9c', '#bc4761', '#8b5ea3', '#57952f', '#657886'];

@Component({
  selector: 'app-organogram',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    IconDirective,
    SideDrawerComponent,
  ],
  templateUrl: './organogram.component.html',
  styleUrl: './organogram.component.scss',
})
export class OrganogramComponent {
  private readonly repository = inject(OrganogramRepository);
  private readonly toast = inject(ToastService);
  private readonly alertDialog = inject(AlertDialogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  readonly historyMode = this.route.snapshot.data['mode'] === 'history';
  readonly colors = NODE_COLORS;
  readonly versions = signal<OrganogramVersion[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly selectedVersionId = signal<string | null>(null);
  readonly selectedNodeId = signal<string | null>(null);
  readonly draft = signal<DraftChart | null>(null);
  readonly editing = computed(() => this.draft() !== null);
  readonly nodeEditorOpen = signal(false);
  readonly editingNodeId = signal<string | null>(null);
  readonly search = signal('');
  readonly collapsed = signal<Set<string>>(new Set());
  readonly zoom = signal(1);
  readonly panning = signal(false);
  private panPointerId: number | null = null;
  private panStartX = 0;
  private panStartY = 0;
  private panScrollLeft = 0;
  private panScrollTop = 0;
  private panMoved = false;
  readonly canManage = computed(() => this.auth.canEditPage('organograma/painel'));
  readonly latestVersions = computed(() => {
    const latest = new Map<string, OrganogramVersion>();
    for (const version of this.versions()) {
      const current = latest.get(version.chart_id);
      if (!current || version.version_number > current.version_number)
        latest.set(version.chart_id, version);
    }
    return [...latest.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  });
  readonly selectedVersion = computed(
    () => this.versions().find((version) => version.id === this.selectedVersionId()) ?? null,
  );
  readonly currentVersion = computed(
    () =>
      this.latestVersions().find(
        (version) => version.chart_id === this.selectedVersion()?.chart_id,
      ) ?? null,
  );
  readonly isHistorical = computed(
    () => !!this.selectedVersion() && this.selectedVersion()?.id !== this.currentVersion()?.id,
  );
  readonly displayNodes = computed(
    () => this.draft()?.nodes ?? this.selectedVersion()?.nodes ?? [],
  );
  readonly tree = computed(() => buildOrganogram(this.displayNodes(), this.search()));
  readonly selectedNode = computed(
    () => this.displayNodes().find((node) => node.id === this.selectedNodeId()) ?? null,
  );
  readonly peopleTotal = computed(() =>
    this.displayNodes().reduce((sum, node) => sum + node.headcount, 0),
  );
  readonly vacancyTotal = computed(() =>
    this.displayNodes().reduce((sum, node) => sum + node.vacancies, 0),
  );
  readonly departmentTotal = computed(
    () =>
      new Set(
        this.displayNodes()
          .map((node) => node.department.trim())
          .filter(Boolean),
      ).size,
  );
  readonly historyVersions = computed(() =>
    [...this.versions()].sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || b.version_number - a.version_number,
    ),
  );
  readonly chartForm = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2), Validators.maxLength(120)],
    }),
    description: new FormControl('', { nonNullable: true, validators: Validators.maxLength(1000) }),
    change_note: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
  });
  readonly nodeForm = new FormGroup({
    position: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    person_name: new FormControl('', { nonNullable: true, validators: Validators.maxLength(120) }),
    department: new FormControl('', { nonNullable: true, validators: Validators.maxLength(120) }),
    parent_id: new FormControl('', { nonNullable: true }),
    color: new FormControl(NODE_COLORS[0], { nonNullable: true }),
    headcount: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(99999)],
    }),
    vacancies: new FormControl(0, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0), Validators.max(99999)],
    }),
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const versionId = params.get('versao');
      const next = versionId
        ? this.versions().find((version) => version.id === versionId)
        : (this.latestVersions().find(
            (version) => version.chart_id === this.selectedVersion()?.chart_id,
          ) ?? this.latestVersions()[0]);
      if (next) {
        this.selectedVersionId.set(next.id);
        this.selectedNodeId.set(null);
        this.collapsed.set(new Set());
      }
    });
    void this.load();
  }

  async load(preferredId?: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const versions = await this.repository.fetchAll();
      this.versions.set(versions);
      const requestedId = preferredId ?? this.route.snapshot.queryParamMap.get('versao');
      const requestedChart = this.route.snapshot.queryParamMap.get('organograma');
      const chosen =
        versions.find((version) => version.id === requestedId) ??
        versions.find((version) => version.id === this.selectedVersionId()) ??
        versions
          .filter((version) => version.chart_id === requestedChart)
          .sort((a, b) => b.version_number - a.version_number)[0] ??
        this.latestVersions()[0];
      this.selectedVersionId.set(chosen?.id ?? null);
    } catch (error) {
      this.error.set(errorMessage(error, 'Não foi possível carregar os organogramas.'));
    } finally {
      this.loading.set(false);
    }
  }

  selectChart(chartId: string): void {
    if (this.editing()) return;
    const version = this.latestVersions().find((item) => item.chart_id === chartId);
    this.selectedVersionId.set(version?.id ?? null);
    this.selectedNodeId.set(null);
    this.collapsed.set(new Set());
    void this.router.navigate([], { relativeTo: this.route, queryParams: { versao: version?.id } });
  }

  startNew(): void {
    if (!this.canManage()) return;
    this.draft.set({ chart_id: crypto.randomUUID(), title: '', description: '', nodes: [] });
    this.chartForm.reset({ title: '', description: '', change_note: 'Criação do organograma' });
    this.selectedNodeId.set(null);
  }

  startEdit(): void {
    const version = this.selectedVersion();
    if (!version || !this.canManage()) return;
    this.draft.set({
      chart_id: version.chart_id,
      title: version.title,
      description: version.description,
      nodes: structuredClone(version.nodes),
    });
    this.chartForm.reset({
      title: version.title,
      description: version.description,
      change_note: '',
    });
    this.collapsed.set(new Set());
  }

  cancelEdit(): void {
    this.draft.set(null);
    this.nodeEditorOpen.set(false);
    this.selectedNodeId.set(null);
  }

  leaveEditor(): boolean {
    return !this.editing() || window.confirm('Descartar as alterações não salvas do organograma?');
  }

  async saveChart(): Promise<void> {
    const draft = this.draft();
    if (!draft || !this.canManage() || this.saving()) return;
    this.chartForm.markAllAsTouched();
    if (
      this.chartForm.invalid ||
      this.chartForm.controls.title.value.trim().length < 2 ||
      !draft.nodes.length
    ) {
      this.toast.error('Informe o título e cadastre pelo menos um cargo.');
      return;
    }
    this.saving.set(true);
    try {
      const form = this.chartForm.getRawValue();
      const saved = await this.repository.save({
        chart_id: draft.chart_id,
        title: form.title.trim(),
        description: form.description.trim(),
        change_note: form.change_note.trim(),
        nodes: draft.nodes,
      });
      this.draft.set(null);
      await this.load(saved.id);
      await this.router.navigate([], { relativeTo: this.route, queryParams: { versao: saved.id } });
      this.toast.success(`Organograma salvo como versão ${saved.version_number}.`);
    } catch (error) {
      this.toast.error(errorMessage(error, 'Não foi possível salvar o organograma.'));
    } finally {
      this.saving.set(false);
    }
  }

  availableParents(): OrganogramNode[] {
    const editingId = this.editingNodeId();
    return this.displayNodes().filter(
      (node) => !editingId || !isDescendant(this.displayNodes(), editingId, node.id),
    );
  }

  openNodeEditor(node?: OrganogramNode, parentId?: string): void {
    if (!this.editing()) return;
    this.editingNodeId.set(node?.id ?? null);
    this.nodeForm.reset({
      position: node?.position ?? '',
      person_name: node?.person_name ?? '',
      department: node?.department ?? '',
      parent_id: node?.parent_id ?? parentId ?? '',
      color: node?.color ?? NODE_COLORS[0],
      headcount: node?.headcount ?? 0,
      vacancies: node?.vacancies ?? 0,
    });
    this.nodeEditorOpen.set(true);
  }

  saveNode(): void {
    const draft = this.draft();
    if (!draft) return;
    this.nodeForm.markAllAsTouched();
    if (this.nodeForm.invalid || (draft.nodes.length >= 200 && !this.editingNodeId())) {
      this.toast.error(
        draft.nodes.length >= 200
          ? 'O limite é de 200 cargos por organograma.'
          : 'Preencha o cargo e os quantitativos corretamente.',
      );
      return;
    }
    const form = this.nodeForm.getRawValue();
    if (
      !form.position.trim() ||
      !Number.isInteger(Number(form.headcount)) ||
      !Number.isInteger(Number(form.vacancies)) ||
      (form.parent_id && !draft.nodes.some((node) => node.id === form.parent_id))
    )
      return;
    const id = this.editingNodeId() ?? crypto.randomUUID();
    if (form.parent_id && isDescendant(draft.nodes, id, form.parent_id)) return;
    const node: OrganogramNode = {
      id,
      parent_id: form.parent_id || null,
      position: form.position.trim(),
      person_name: form.person_name.trim(),
      department: form.department.trim(),
      color: NODE_COLORS.includes(form.color) ? form.color : NODE_COLORS[0],
      headcount: Number(form.headcount),
      vacancies: Number(form.vacancies),
      order_index: this.editingNodeId()
        ? (draft.nodes.find((item) => item.id === id)?.order_index ?? 0)
        : draft.nodes.length,
    };
    this.draft.set({
      ...draft,
      nodes: this.editingNodeId()
        ? draft.nodes.map((item) => (item.id === id ? node : item))
        : [...draft.nodes, node],
    });
    this.selectedNodeId.set(id);
    this.nodeEditorOpen.set(false);
  }

  async deleteNode(node: OrganogramNode): Promise<void> {
    const draft = this.draft();
    if (!draft) return;
    const confirmed = await this.alertDialog.confirm(
      `Excluir ${node.position} e todos os cargos subordinados?`,
      'Excluir cargo',
    );
    if (!confirmed) return;
    this.draft.set({ ...draft, nodes: withoutSubtree(draft.nodes, node.id) });
    this.selectedNodeId.set(null);
  }

  toggleCollapse(id: string): void {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  collapseAll(): void {
    this.collapsed.set(new Set(this.displayNodes().map((node) => node.id)));
  }

  expandAll(): void {
    this.collapsed.set(new Set());
  }

  updateSearch(value: string): void {
    this.search.set(value);
    this.expandAll();
  }

  changeZoom(delta: number): void {
    this.zoom.update((value) =>
      Math.min(1.5, Math.max(0.6, Math.round((value + delta) * 10) / 10)),
    );
  }

  startCanvasPan(event: PointerEvent, canvas: HTMLElement): void {
    if (event.button !== 0 || this.panPointerId !== null) return;
    this.panPointerId = event.pointerId;
    this.panStartX = event.clientX;
    this.panStartY = event.clientY;
    this.panScrollLeft = canvas.scrollLeft;
    this.panScrollTop = canvas.scrollTop;
    this.panMoved = false;
  }

  moveCanvasPan(event: PointerEvent, canvas: HTMLElement): void {
    if (event.pointerId !== this.panPointerId) return;
    const deltaX = event.clientX - this.panStartX;
    const deltaY = event.clientY - this.panStartY;
    if (!this.panMoved && Math.hypot(deltaX, deltaY) < 4) return;
    if (!this.panMoved) canvas.setPointerCapture(event.pointerId);
    this.panMoved = true;
    this.panning.set(true);
    event.preventDefault();
    canvas.scrollLeft = this.panScrollLeft - deltaX;
    canvas.scrollTop = this.panScrollTop - deltaY;
  }

  endCanvasPan(event: PointerEvent, canvas: HTMLElement): void {
    if (event.pointerId !== this.panPointerId) return;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    this.panPointerId = null;
    this.panning.set(false);
    if (this.panMoved) window.setTimeout(() => (this.panMoved = false), 0);
  }

  selectNode(id: string): void {
    if (this.panMoved) {
      this.panMoved = false;
      return;
    }
    this.selectedNodeId.set(id);
  }

  toggleNodeCollapse(id: string): void {
    if (this.panMoved) {
      this.panMoved = false;
      return;
    }
    this.toggleCollapse(id);
  }

  openRootNodeEditor(): void {
    if (this.panMoved) {
      this.panMoved = false;
      return;
    }
    this.openNodeEditor();
  }

  print(): void {
    this.search.set('');
    this.expandAll();
    window.setTimeout(() => window.print(), 0);
  }
}
