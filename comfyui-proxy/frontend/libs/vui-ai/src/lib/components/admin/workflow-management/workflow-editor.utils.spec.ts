import { ComfyGraph, WorkflowParamDef } from '@vui/ui';
import {
  addPatchToAdvanced,
  buildLoraPatch,
  buildTestSkeleton,
  detectOutputs,
  itemsToParams,
  itemToParam,
  newParamItem,
  parseEnumValues,
  paramToItem,
  patchValueKeys,
  targetExists,
} from './workflow-editor.utils';

const graph: ComfyGraph = {
  checkpoint: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: '' } },
  sampler: {
    class_type: 'KSampler',
    inputs: { steps: 20, model: ['checkpoint', 0] },
  },
  save_image: { class_type: 'SaveImage', inputs: { images: ['sampler', 0] } },
  video: { class_type: 'VHS_VideoCombine', inputs: {} },
};

describe('param conversion', () => {
  const roundTrip = (def: WorkflowParamDef) =>
    itemToParam(paramToItem('p', def)).def;

  it('round-trips every kind of param without losing fields', () => {
    const defs: WorkflowParamDef[] = [
      { type: 'int', label: 'Steps', default: 20, min: 10, max: 40, targets: ['sampler.inputs.steps'] },
      { type: 'float', default: 0.5, min: 0, max: 1 },
      { type: 'string', scope: 'server', maxLength: 20000, targets: ['a.inputs.text'] },
      { type: 'bool', default: false, required: true, extraTokenCost: 5 },
      { type: 'enum', values: ['fast', 'high', 3], default: 'fast', map: { fast: 20, high: 40, '3': 3 } },
      { type: 'image', source: 'input_image', targets: ['load.inputs.image'] },
      { type: 'image', label: 'Your photo', targets: ['load.inputs.image'] },
      { type: 'video', required: false, targets: ['clip.inputs.video'] },
      { type: 'audio', targets: ['voice.inputs.audio'] },
      { type: 'string', scope: 'task', required: true, targets: ['prompt.inputs.text'] },
      { type: 'enum', scope: 'task', values: ['a', 'b'], default: 'a' },
      {
        type: 'bool',
        patches: { true: [{ op: 'setInput', target: 'sampler.inputs.cfg', value: 6 }] },
      },
      { type: 'string', mode: 'append', futureField: 1 } as WorkflowParamDef,
    ];
    for (const def of defs) expect(roundTrip(def)).toEqual(def);
  });

  it('keeps the scope default implicit and file params server scoped', () => {
    const user = itemToParam({ ...newParamItem('a'), scope: 'user' }).def;
    expect(user).toEqual({ type: 'string' });
    for (const type of ['image', 'video', 'audio'] as const) {
      const file = itemToParam({ ...newParamItem('f'), type, scope: 'user', required: true }).def;
      expect(file).toEqual({ type });
      expect(paramToItem('f', { type }).scope).toBe('server');
    }
  });

  it('treats a file as required unless it says otherwise', () => {
    expect(paramToItem('f', { type: 'image' }).required).toBe(true);
    expect(paramToItem('f', { type: 'audio', required: false }).required).toBe(false);
    expect(paramToItem('s', { type: 'string' }).required).toBe(false);
    expect(
      itemToParam({ ...newParamItem('f'), type: 'video', required: false }).def
    ).toEqual({ type: 'video', required: false });
  });

  it('writes the task scope', () => {
    expect(
      itemToParam({ ...newParamItem('p'), scope: 'task' }).def
    ).toEqual({ type: 'string', scope: 'task' });
    expect(paramToItem('p', { type: 'string', scope: 'task' }).scope).toBe('task');
  });

  it('turns numeric enum entries into numbers', () => {
    expect(parseEnumValues(' a, 2 ,3.5,, b ')).toEqual(['a', 2, 3.5, 'b']);
  });

  it('reports bad numbers, defaults and missing enum values', () => {
    const errors = (patch: object) =>
      itemToParam({ ...newParamItem('x'), ...patch }).errors.join();
    expect(errors({ type: 'int', min: 'abc' })).toMatch(/min must be a number/);
    expect(errors({ type: 'int', defaultText: 'x' })).toMatch(/default must be a number/);
    expect(errors({ type: 'bool', defaultText: 'yes' })).toMatch(/true or false/);
    expect(errors({ type: 'enum' })).toMatch(/enum needs values/);
    expect(errors({ type: 'enum', valuesText: 'a,b', defaultText: 'c' })).toMatch(
      /one of its values/
    );
  });

  it('rejects advanced JSON that is invalid or repeats a basic field', () => {
    const errors = (advancedText: string) =>
      itemToParam({ ...newParamItem('x'), advancedText }).errors.join();
    expect(errors('{ nope')).toMatch(/advanced JSON/);
    expect(errors('[1]')).toMatch(/must be an object/);
    expect(errors('{"label":"x"}')).toMatch(/not in the advanced JSON/);
  });

  it('validates names across the list', () => {
    const { params, errors } = itemsToParams([
      newParamItem('good'),
      newParamItem('good'),
      newParamItem('1bad'),
      newParamItem(''),
    ]);
    expect(Object.keys(params)).toEqual(['good']);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toMatch(/used twice/);
  });
});

describe('graph helpers', () => {
  it('checks that a target exists in the graph', () => {
    expect(targetExists(graph, 'sampler.inputs.steps')).toBe(true);
    expect(targetExists(graph, 'sampler.inputs.nope')).toBe(false);
    expect(targetExists(graph, 'nope.inputs.steps')).toBe(false);
    expect(targetExists(graph, 'garbage')).toBe(false);
    expect(targetExists(null, 'sampler.inputs.steps')).toBe(false);
  });

  it('detects saving nodes as outputs, the first one being the final result', () => {
    expect(detectOutputs(graph)).toEqual([
      { name: 'save_image', kind: 'image', node: 'save_image', role: 'final' },
      { name: 'video', kind: 'video', node: 'video', role: 'extra' },
    ]);
    expect(detectOutputs({ '1268': { class_type: 'SaveImage', inputs: {} } })[0]?.name).toBe(
      'out_1268'
    );
    expect(detectOutputs(null)).toEqual([]);
  });
});

describe('lora patch', () => {
  const patch = buildLoraPatch({
    nodeId: 'lora_light',
    loraName: 'light.safetensors',
    after: 'checkpoint',
    strength: 0.8,
  });

  it('builds an insertNode patch', () => {
    expect(patch).toEqual({
      op: 'insertNode',
      id: 'lora_light',
      class_type: 'LoraLoader',
      title: 'lora_light',
      after: 'checkpoint',
      inputs: {
        lora_name: 'light.safetensors',
        strength_model: 0.8,
        strength_clip: 0.8,
      },
    });
  });

  it('adds it to empty and existing advanced JSON without losing other settings', () => {
    const first = addPatchToAdvanced('', 'true', patch);
    expect(JSON.parse(first.text ?? '')).toEqual({ patches: { true: [patch] } });

    const second = addPatchToAdvanced(
      JSON.stringify({ extraTokenCost: 5, patches: { true: [patch] } }),
      'true',
      { ...patch, id: 'lora_two' } as typeof patch
    );
    const parsed = JSON.parse(second.text ?? '');
    expect(parsed.extraTokenCost).toBe(5);
    expect(parsed.patches.true).toHaveLength(2);
  });

  it('refuses to edit broken advanced JSON', () => {
    expect(addPatchToAdvanced('{ nope', 'true', patch)).toEqual({
      text: null,
      error: 'Fix the advanced JSON first',
    });
  });

  it('offers the values of the param as patch keys', () => {
    expect(patchValueKeys({ ...newParamItem('a'), type: 'bool' })).toEqual(['true', 'false']);
    expect(
      patchValueKeys({ ...newParamItem('a'), type: 'enum', valuesText: 'happy, 2' })
    ).toEqual(['happy', '2']);
    expect(patchValueKeys(newParamItem('a'))).toEqual([]);
  });
});

describe('buildTestSkeleton', () => {
  it('splits user, server and task params and fills sample values', () => {
    const { values, server, task } = buildTestSkeleton({
      steps: { type: 'int', min: 10, default: 20 },
      lighting: { type: 'bool' },
      mood: { type: 'enum', values: ['happy', 'sad'] },
      checkpointName: { type: 'string', scope: 'server' },
      inputImage: { type: 'image' },
      clip: { type: 'video' },
      voice: { type: 'audio' },
      editPrompt: { type: 'string', scope: 'task' },
      strength: { type: 'int', scope: 'task', default: 5 },
    });
    expect(values).toEqual({ steps: 20, lighting: false, mood: 'happy' });
    expect(server).toEqual({
      checkpointName: 'sample text',
      inputImage: 'test_image.jpg',
      clip: 'test_video.mp4',
      voice: 'test_audio.mp3',
    });
    expect(task).toEqual({ editPrompt: 'sample text', strength: 5 });
  });
});
