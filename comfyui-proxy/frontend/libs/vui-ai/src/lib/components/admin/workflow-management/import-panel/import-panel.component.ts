import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import {
  AllowedNodeClass,
  ComfyGraph,
  NotificationService,
  VuiModule,
  WorkflowAdminService,
  WorkflowImportResult,
} from '@vui/ui';
import { AllowNodeClassDialogComponent } from '../node-classes/allow-node-class-dialog/allow-node-class-dialog.component';
import { parseJson } from '../workflow-editor.utils';

interface ImportRow {
  oldId: string;
  newId: string;
  classType: string;
  title: string;
}

export interface ImportedGraph {
  graph: ComfyGraph;
  sourceIds: Record<string, string>;
}

const NODE_ID_RE = /^[A-Za-z0-9_:-]+$/;

@Component({
  selector: 'lib-workflow-import-panel',
  imports: [VuiModule],
  templateUrl: './import-panel.component.html',
  styleUrl: './import-panel.component.scss',
})
export class WorkflowImportPanelComponent {
  private readonly service = inject(WorkflowAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  /** Existing workflow: its node ids are kept when the graph is re-exported. */
  workflowKey = input<string | null>(null);
  imported = output<ImportedGraph>();

  rawText = signal('');
  busy = signal(false);
  error = signal<string | null>(null);
  result = signal<WorkflowImportResult | null>(null);
  rows = signal<ImportRow[]>([]);
  /** The node classes of the graph that are not allowed yet; each leaves the list once allowed. */
  disallowed = signal<string[]>([]);

  /** Row names that are invalid or used twice; renaming cannot be applied until empty. */
  nameProblems = computed(() => {
    const seen = new Set<string>();
    const problems: string[] = [];
    for (const row of this.rows()) {
      const id = row.newId.trim();
      if (!NODE_ID_RE.test(id)) problems.push(`"${id}" is not a valid node id`);
      else if (seen.has(id)) problems.push(`"${id}" is used twice`);
      seen.add(id);
    }
    return problems;
  });

  convert() {
    this.run({});
  }

  applyNames() {
    if (this.nameProblems().length) return;
    const aliases: Record<string, string> = {};
    for (const row of this.rows()) aliases[row.oldId] = row.newId.trim();
    this.run(aliases);
  }

  use() {
    const result = this.result();
    if (!result) return;
    this.imported.emit({ graph: result.graph, sourceIds: result.sourceIds });
    this.notification.show('Graph replaced. Re-check params and outputs.');
  }

  /** Opens the dialog to allow one of the refused classes; it leaves the list once it is allowed. */
  onAllow(className: string) {
    this.dialog
      .open<AllowNodeClassDialogComponent, { className: string }, AllowedNodeClass | undefined>(
        AllowNodeClassDialogComponent,
        { data: { className } }
      )
      .afterClosed()
      .subscribe((added) => {
        if (!added) return;
        this.disallowed.update((list) => list.filter((name) => name !== added.className));
        this.notification.show(`Allowed "${added.className}"`);
      });
  }

  private run(aliases: Record<string, string>) {
    const parsed = parseJson<unknown>(this.rawText());
    if (parsed.error) {
      this.error.set(`Not valid JSON: ${parsed.error}`);
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    const key = this.workflowKey();
    this.service
      .importGraph({
        graph: parsed.value,
        ...(Object.keys(aliases).length ? { aliases } : {}),
        ...(key ? { key } : {}),
      })
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          this.result.set(result);
          this.rows.set(this.toRows(result));
          this.disallowed.set(result.disallowedClasses ?? []);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.message ?? 'Import failed');
        },
      });
  }

  private toRows(result: WorkflowImportResult): ImportRow[] {
    return Object.entries(result.graph).map(([newId, node]) => ({
      newId,
      oldId: result.sourceIds[newId] ?? newId,
      classType: node.class_type,
      title: node._meta?.title ?? '',
    }));
  }
}
