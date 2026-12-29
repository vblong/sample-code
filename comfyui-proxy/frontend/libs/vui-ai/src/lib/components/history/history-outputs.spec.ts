import { TaskOrderOutput } from '@vui/ui';
import { historyOutputs } from './history-outputs';

const output = (index: number, role: TaskOrderOutput['role']): TaskOrderOutput => ({
  name: `o${index}`,
  kind: 'image',
  role,
  index,
  url: `u${index}`,
});

describe('historyOutputs', () => {
  it('keeps the final files, in the order they came', () => {
    const result = historyOutputs([
      output(0, 'preview'),
      output(1, 'final'),
      output(2, 'extra'),
      output(3, 'final'),
    ]);
    expect(result.map((o) => o.index)).toEqual([1, 3]);
  });

  it('takes the first file when none is marked final', () => {
    expect(
      historyOutputs([output(0, 'preview'), output(1, 'extra')]).map((o) => o.index)
    ).toEqual([0]);
  });

  it('has nothing for no files, and does not change the list it is given', () => {
    expect(historyOutputs([])).toEqual([]);
    const list = [output(0, 'preview'), output(1, 'final')];
    historyOutputs(list);
    expect(list.map((o) => o.index)).toEqual([0, 1]);
  });
});
