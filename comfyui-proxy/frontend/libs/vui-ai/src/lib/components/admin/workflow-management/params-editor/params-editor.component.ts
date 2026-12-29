import { Component, computed, inject, input, model } from '@angular/core';
import {
  ComfyGraph,
  isFileParamType,
  NotificationService,
  VuiModule,
  WorkflowParamType,
} from '@vui/ui';
import {
  addPatchToAdvanced,
  buildLoraPatch,
  makeTarget,
  newParamItem,
  nodeIds,
  nodeInputFields,
  nodeLabel,
  ParamItem,
  patchValueKeys,
  targetExists,
} from '../workflow-editor.utils';

/** Input of the "add LoRA" helper, kept outside the param so it is never saved. */
interface LoraForm {
  nodeId: string;
  loraName: string;
  after: string;
  strength: number;
  valueKey: string;
}

@Component({
  selector: 'lib-workflow-params-editor',
  imports: [VuiModule],
  templateUrl: './params-editor.component.html',
  styleUrl: './params-editor.component.scss',
})
export class WorkflowParamsEditorComponent {
  private readonly notification = inject(NotificationService);
  private readonly loraForms = new Map<ParamItem, LoraForm>();

  items = model.required<ParamItem[]>();
  graph = input<ComfyGraph | null>(null);

  readonly types: WorkflowParamType[] = [
    'string',
    'int',
    'float',
    'bool',
    'enum',
    'image',
    'video',
    'audio',
  ];

  nodes = computed(() => nodeIds(this.graph()));

  isFile(item: ParamItem) {
    return isFileParamType(item.type);
  }

  label(id: string) {
    return nodeLabel(this.graph(), id);
  }

  fields(item: ParamItem) {
    return nodeInputFields(this.graph(), item.pickNode);
  }

  targetOk(target: string) {
    return targetExists(this.graph(), target);
  }

  add() {
    this.items.update((list) => [...list, newParamItem()]);
  }

  remove(item: ParamItem) {
    this.loraForms.delete(item);
    this.items.update((list) => list.filter((i) => i !== item));
  }

  /** A file is always server scoped and required until said otherwise; leaving it resets both. */
  changeType(item: ParamItem, type: WorkflowParamType) {
    const wasFile = isFileParamType(item.type);
    item.type = type;
    if (isFileParamType(type)) {
      item.scope = 'server';
      item.required = true;
    } else if (wasFile) {
      item.scope = 'user';
      item.required = false;
      item.source = '';
    }
  }

  addTarget(item: ParamItem) {
    if (!item.pickNode || !item.pickField) return;
    const target = makeTarget(item.pickNode, item.pickField);
    if (!item.targets.includes(target)) item.targets = [...item.targets, target];
    item.pickField = '';
  }

  removeTarget(item: ParamItem, target: string) {
    item.targets = item.targets.filter((t) => t !== target);
  }

  lora(item: ParamItem): LoraForm {
    let form = this.loraForms.get(item);
    if (!form) {
      form = {
        nodeId: '',
        loraName: '',
        after: '',
        strength: 0.8,
        valueKey: '',
      };
      this.loraForms.set(item, form);
    }
    return form;
  }

  patchKeys(item: ParamItem) {
    return patchValueKeys(item);
  }

  addLora(item: ParamItem) {
    const form = this.lora(item);
    const valueKey = form.valueKey || this.patchKeys(item)[0] || '';
    const nodeId = form.nodeId.trim() || `lora_${item.name || 'option'}`;
    if (!form.loraName.trim() || !form.after || !valueKey) {
      this.notification.showWarnResponse(
        'Pick the value, the node to insert after and the LoRA file name'
      );
      return;
    }
    const result = addPatchToAdvanced(
      item.advancedText,
      valueKey,
      buildLoraPatch({
        nodeId,
        loraName: form.loraName.trim(),
        after: form.after,
        strength: Number(form.strength),
      })
    );
    if (result.error || result.text === null) {
      this.notification.showWarnResponse(result.error ?? 'Could not add the LoRA');
      return;
    }
    item.advancedText = result.text;
    form.nodeId = '';
    form.loraName = '';
  }
}
