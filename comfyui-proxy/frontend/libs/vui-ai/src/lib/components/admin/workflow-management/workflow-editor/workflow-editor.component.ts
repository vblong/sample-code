import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AllowedNodeClass,
  ComfyGraph,
  ConfirmationDialogComponent,
  NotificationService,
  VuiModule,
  WORKFLOW_CONTEXT_PROVIDERS,
  WorkflowAdminService,
  WorkflowDefinition,
  WorkflowDetail,
  WorkflowDraft,
  WorkflowOutputDef,
} from '@vui/ui';
import { WorkflowImportPanelComponent, ImportedGraph } from '../import-panel/import-panel.component';
import { AllowNodeClassDialogComponent } from '../node-classes/allow-node-class-dialog/allow-node-class-dialog.component';
import { disallowedClassesFromErrors } from '../node-classes/node-class.utils';
import { WorkflowOutputsEditorComponent } from '../outputs-editor/outputs-editor.component';
import { WorkflowParamsEditorComponent } from '../params-editor/params-editor.component';
import { WorkflowTestPanelComponent } from '../test-panel/test-panel.component';
import {
  isPlainObject,
  itemsToParams,
  ParamItem,
  paramToItem,
  parseJson,
  WORKFLOW_KEY_RE,
} from '../workflow-editor.utils';

@Component({
  selector: 'lib-workflow-editor',
  imports: [
    VuiModule,
    MatTabsModule,
    WorkflowImportPanelComponent,
    WorkflowParamsEditorComponent,
    WorkflowOutputsEditorComponent,
    WorkflowTestPanelComponent,
  ],
  templateUrl: './workflow-editor.component.html',
  styleUrl: './workflow-editor.component.scss',
})
export class WorkflowEditorComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(WorkflowAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  readonly contextProviderOptions = WORKFLOW_CONTEXT_PROVIDERS;
  readonly versionColumns = ['version', 'status', 'note', 'createdAt', 'actions'];

  key = signal('');
  isNew = signal(true);
  loading = signal(false);
  saving = signal(false);
  detail = signal<WorkflowDetail | null>(null);
  loadedVersion = signal<number | null>(null);

  graphText = signal('');
  sourceIds = signal<Record<string, string>>({});
  paramItems = signal<ParamItem[]>([]);
  outputs = signal<WorkflowOutputDef[]>([]);
  contextProviders = signal<string[]>([]);
  note = signal('');
  activate = signal(true);

  errors = signal<string[]>([]);
  validMessage = signal<string | null>(null);

  /** The node classes the messages complain about, so each one can be allowed from here. */
  disallowedClasses = computed(() => disallowedClassesFromErrors(this.errors()));

  private readonly parsedGraph = computed(() =>
    parseJson<unknown>(this.graphText())
  );
  graph = computed<ComfyGraph | null>(() => {
    const value = this.parsedGraph().value;
    return isPlainObject(value) ? (value as ComfyGraph) : null;
  });
  graphError = computed(() => {
    if (!this.graphText().trim()) return null;
    const parsed = this.parsedGraph();
    if (parsed.error) return parsed.error;
    return this.graph() ? null : 'The graph must be a JSON object';
  });
  nodeCount = computed(() => Object.keys(this.graph() ?? {}).length);
  keyValid = computed(() => WORKFLOW_KEY_RE.test(this.key()));
  canTest = computed(() => !this.isNew() && this.loadedVersion() !== null);

  ngOnInit() {
    const key = this.route.snapshot.paramMap.get('key');
    if (key) {
      this.isNew.set(false);
      this.key.set(key);
      this.load(key);
    }
  }

  /** Loads the workflow and opens `version`, else the active version, else the latest. */
  private load(key: string, version?: number) {
    this.loading.set(true);
    this.service.get(key).subscribe({
      next: (detail) => {
        this.detail.set(detail);
        const target =
          version ?? detail.active?.version ?? detail.versions[0]?.version;
        if (target === undefined) {
          this.loading.set(false);
          return;
        }
        this.openVersion(target);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
        this.router.navigate(['/admin/workflows']);
      },
    });
  }

  private openVersion(version: number) {
    const active = this.detail()?.active;
    if (active?.version === version) {
      this.populate(active);
      this.loading.set(false);
      return;
    }
    this.service.getVersion(this.key(), version).subscribe({
      next: (definition) => {
        this.populate(definition);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  private populate(definition: WorkflowDefinition) {
    this.loadedVersion.set(definition.version);
    this.graphText.set(JSON.stringify(definition.graph, null, 2));
    this.sourceIds.set(definition.sourceIds ?? {});
    this.paramItems.set(
      Object.entries(definition.params).map(([name, def]) =>
        paramToItem(name, def)
      )
    );
    this.outputs.set(definition.outputs.map((output) => ({ ...output })));
    this.contextProviders.set([...(definition.contextProviders ?? [])]);
    this.errors.set([]);
    this.validMessage.set(null);
  }

  private refreshDetail() {
    this.service
      .get(this.key())
      .subscribe((detail) => this.detail.set(detail));
  }

  onImported(imported: ImportedGraph) {
    this.graphText.set(JSON.stringify(imported.graph, null, 2));
    this.sourceIds.set(imported.sourceIds);
    this.errors.set([]);
    this.validMessage.set(null);
  }

  private buildDraft(): { draft: WorkflowDraft | null; errors: string[] } {
    const errors: string[] = [];
    const graph = this.graph();
    if (!graph) {
      errors.push(`Graph: ${this.graphError() ?? 'paste or import a graph'}`);
    }
    const { params, errors: paramErrors } = itemsToParams(this.paramItems());
    errors.push(...paramErrors);

    const outputs = this.outputs().map((output) => {
      const clean: WorkflowOutputDef = {
        name: output.name.trim(),
        kind: output.kind,
        node: output.node,
      };
      if (output.role) clean.role = output.role;
      if (output.multiple) clean.multiple = true;
      if (output.optional) clean.optional = true;
      return clean;
    });
    if (!outputs.length) errors.push('Add at least one output');

    if (errors.length || !graph) return { draft: null, errors };

    const draft: WorkflowDraft = { graph, params, outputs };
    if (this.contextProviders().length) {
      draft.contextProviders = [...this.contextProviders()];
    }
    if (Object.keys(this.sourceIds()).length) {
      draft.sourceIds = { ...this.sourceIds() };
    }
    return { draft, errors };
  }

  /** Allows a refused class, then validates again, so the messages that depended on it go away. */
  onAllowClass(className: string) {
    this.dialog
      .open<AllowNodeClassDialogComponent, { className: string }, AllowedNodeClass | undefined>(
        AllowNodeClassDialogComponent,
        { data: { className } }
      )
      .afterClosed()
      .subscribe((added) => {
        if (!added) return;
        this.notification.show(`Allowed "${added.className}"`);
        this.validate();
      });
  }

  validate() {
    this.validMessage.set(null);
    const { draft, errors } = this.buildDraft();
    if (!draft) {
      this.errors.set(errors);
      return;
    }
    this.service.validate(draft).subscribe({
      next: (result) => {
        this.errors.set(result.errors);
        this.validMessage.set(
          result.valid ? 'Valid. Every param value was simulated and checked.' : null
        );
      },
      error: (err) => this.notification.showHttpErrorResponse(err),
    });
  }

  save(force = false) {
    this.validMessage.set(null);
    const key = this.key().trim();
    if (!WORKFLOW_KEY_RE.test(key)) {
      this.errors.set([
        'Key: 2-64 characters, lowercase letters, digits, - and _, starting with a letter',
      ]);
      return;
    }
    const { draft, errors } = this.buildDraft();
    if (!draft) {
      this.errors.set(errors);
      return;
    }
    this.errors.set([]);
    this.saving.set(true);
    this.service
      .save(key, {
        ...draft,
        note: this.note().trim() || undefined,
        activate: this.activate(),
        ...(force ? { force: true } : {}),
      })
      .subscribe({
        next: (saved) => {
          this.saving.set(false);
          this.note.set('');
          this.notification.showSaved();
          if (this.isNew()) {
            this.router.navigate(['/admin/workflows/edit', key]);
          } else {
            this.load(key, saved.version);
          }
        },
        error: (err) => {
          this.saving.set(false);
          if (this.isTaskConflict(err)) {
            this.confirmForce(err).subscribe((ok) => ok && this.save(true));
            return;
          }
          this.errors.set(err?.error?.errors ?? []);
          this.notification.showHttpErrorResponse(err);
        },
      });
  }

  private confirm(title: string, description: string) {
    return this.dialog
      .open(ConfirmationDialogComponent, { data: { title, description } })
      .afterClosed();
  }

  /** 409: activating would leave tasks whose presets no longer fit. */
  private isTaskConflict(err: { status?: number; error?: { errors?: unknown } }) {
    return err?.status === 409 && Array.isArray(err.error?.errors);
  }

  private confirmForce(err: { error: { errors: string[] } }) {
    const lines = err.error.errors;
    const shown = lines.slice(0, 5).join(' · ');
    const more = lines.length > 5 ? ` (+${lines.length - 5} more)` : '';
    return this.confirm(
      'Some tasks would stop working',
      `${shown}${more}. Activate anyway? Those tasks are hidden from users until their presets are fixed.`
    );
  }

  onOpenVersion(version: number) {
    this.confirm(
      `Open version ${version}?`,
      'Unsaved changes in the editor are replaced.'
    ).subscribe((ok) => {
      if (ok) {
        this.loading.set(true);
        this.openVersion(version);
      }
    });
  }

  onActivate(version: number, force = false) {
    this.service.activate(this.key(), version, force).subscribe({
      next: () => {
        this.notification.show(`Version ${version} is now active`);
        this.refreshDetail();
      },
      error: (err) => {
        if (this.isTaskConflict(err)) {
          this.confirmForce(err).subscribe(
            (ok) => ok && this.onActivate(version, true)
          );
          return;
        }
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  onDeleteVersion(version: number) {
    this.confirm(`Delete version ${version}?`, 'This cannot be undone.').subscribe(
      (ok) => {
        if (!ok) return;
        this.service.deleteVersion(this.key(), version).subscribe({
          next: () => {
            this.notification.showDeleted();
            if (this.loadedVersion() === version) this.load(this.key());
            else this.refreshDetail();
          },
          error: (err) => this.notification.showHttpErrorResponse(err),
        });
      }
    );
  }

  onDeleteWorkflow() {
    this.confirm(
      `Delete workflow "${this.key()}"?`,
      'All versions are deleted. This cannot be undone.'
    ).subscribe((ok) => {
      if (!ok) return;
      this.service.deleteWorkflow(this.key()).subscribe({
        next: () => {
          this.notification.showDeleted();
          this.router.navigate(['/admin/workflows']);
        },
        error: (err) => this.notification.showHttpErrorResponse(err),
      });
    });
  }
}
