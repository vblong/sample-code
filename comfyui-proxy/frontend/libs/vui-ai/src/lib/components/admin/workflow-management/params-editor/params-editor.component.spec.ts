import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ComfyGraph } from '@vui/ui';
import { newParamItem, ParamItem } from '../workflow-editor.utils';
import { WorkflowParamsEditorComponent } from './params-editor.component';

const graph: ComfyGraph = {
  checkpoint: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: '' } },
  sampler: { class_type: 'KSampler', inputs: { steps: 20, cfg: 8 } },
};

describe('WorkflowParamsEditorComponent', () => {
  let fixture: ComponentFixture<WorkflowParamsEditorComponent>;
  let component: WorkflowParamsEditorComponent;

  const render = (items: ParamItem[]) => {
    fixture.componentRef.setInput('items', items);
    fixture.componentRef.setInput('graph', graph);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WorkflowParamsEditorComponent],
      providers: [provideNoopAnimations()],
    });
    fixture = TestBed.createComponent(WorkflowParamsEditorComponent);
    component = fixture.componentInstance;
  });

  it('adds and removes params', () => {
    render([]);
    expect(fixture.nativeElement.textContent).toContain('No params');
    component.add();
    expect(component.items()).toHaveLength(1);
    component.remove(component.items()[0]!);
    expect(component.items()).toEqual([]);
  });

  it('offers the inputs of the picked node and adds a target once', () => {
    const item = { ...newParamItem('steps'), type: 'int' as const };
    render([item]);

    item.pickNode = 'sampler';
    expect(component.fields(item)).toEqual(['steps', 'cfg']);

    item.pickField = 'steps';
    component.addTarget(item);
    component.addTarget({ ...item, pickField: 'steps' } as ParamItem);
    expect(item.targets).toEqual(['sampler.inputs.steps']);
    expect(item.pickField).toBe('');
    expect(component.targetOk('sampler.inputs.steps')).toBe(true);
    expect(component.targetOk('sampler.inputs.gone')).toBe(false);

    component.removeTarget(item, 'sampler.inputs.steps');
    expect(item.targets).toEqual([]);
  });

  it('makes a file param server scoped and required, and resets both when it stops being one', () => {
    const item = newParamItem('img');
    component.changeType(item, 'image');
    expect([item.type, item.scope, item.required]).toEqual(['image', 'server', true]);

    item.required = false;
    component.changeType(item, 'video');
    expect([item.type, item.scope, item.required]).toEqual(['video', 'server', true]);

    component.changeType(item, 'string');
    expect([item.type, item.scope, item.required, item.source]).toEqual([
      'string',
      'user',
      false,
      '',
    ]);
  });

  it('keeps the scope of an ordinary param when its type changes', () => {
    const item = { ...newParamItem('checkpointName'), scope: 'server' as const };
    component.changeType(item, 'enum');
    expect([item.type, item.scope]).toEqual(['enum', 'server']);
    const task = { ...newParamItem('prompt'), scope: 'task' as const, required: true };
    component.changeType(task, 'string');
    expect([task.scope, task.required]).toEqual(['task', true]);
  });

  it('offers image, video and audio as types, and the task scope', () => {
    render([newParamItem('x')]);
    expect(component.types).toEqual(
      expect.arrayContaining(['image', 'video', 'audio'])
    );
    expect(component.isFile({ ...newParamItem('f'), type: 'audio' })).toBe(true);
    expect(component.isFile(newParamItem('s'))).toBe(false);
  });

  describe('LoRA helper', () => {
    const bool = (): ParamItem => ({ ...newParamItem('lighting'), type: 'bool' });

    it('writes an insertNode patch for the chosen value into the advanced JSON', () => {
      const item = bool();
      render([item]);
      const form = component.lora(item);
      form.loraName = ' light.safetensors ';
      form.after = 'checkpoint';
      form.strength = 0.6;
      component.addLora(item);

      expect(JSON.parse(item.advancedText)).toEqual({
        patches: {
          true: [
            {
              op: 'insertNode',
              id: 'lora_lighting',
              class_type: 'LoraLoader',
              title: 'lora_lighting',
              after: 'checkpoint',
              inputs: {
                lora_name: 'light.safetensors',
                strength_model: 0.6,
                strength_clip: 0.6,
              },
            },
          ],
        },
      });
      expect(form.loraName).toBe('');
    });

    it('does nothing until the file and the node are chosen', () => {
      const item = bool();
      render([item]);
      component.addLora(item);
      expect(item.advancedText).toBe('');
    });

    it('does not overwrite advanced JSON that is broken', () => {
      const item = { ...bool(), advancedText: '{ nope' };
      render([item]);
      const form = component.lora(item);
      form.loraName = 'a.safetensors';
      form.after = 'checkpoint';
      component.addLora(item);
      expect(item.advancedText).toBe('{ nope');
    });
  });
});
