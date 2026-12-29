import { Component, computed, input, model } from '@angular/core';
import {
  ComfyGraph,
  VuiModule,
  WorkflowOutputDef,
  WorkflowOutputKind,
  WorkflowOutputRole,
} from '@vui/ui';
import { detectOutputs, nodeIds, nodeLabel } from '../workflow-editor.utils';

@Component({
  selector: 'lib-workflow-outputs-editor',
  imports: [VuiModule],
  templateUrl: './outputs-editor.component.html',
  styleUrl: './outputs-editor.component.scss',
})
export class WorkflowOutputsEditorComponent {
  outputs = model.required<WorkflowOutputDef[]>();
  graph = input<ComfyGraph | null>(null);

  readonly kinds: WorkflowOutputKind[] = ['image', 'video', 'audio', 'file'];
  readonly roles: WorkflowOutputRole[] = ['final', 'preview', 'extra'];

  nodes = computed(() => nodeIds(this.graph()));

  label(id: string) {
    return nodeLabel(this.graph(), id);
  }

  hasNode(id: string) {
    return this.nodes().includes(id);
  }

  add() {
    this.outputs.update((list) => [
      ...list,
      { name: '', kind: 'image', node: '', role: 'extra' },
    ]);
  }

  remove(index: number) {
    this.outputs.update((list) => list.filter((_, i) => i !== index));
  }

  detect() {
    this.outputs.set(detectOutputs(this.graph()));
  }
}
