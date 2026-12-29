import { estimateText, formatDuration } from './task-duration';

describe('formatDuration', () => {
  it('shows minutes below an hour', () => {
    expect(formatDuration(1)).toBe('1 minute');
    expect(formatDuration(10)).toBe('10 minutes');
    expect(formatDuration(59)).toBe('59 minutes');
  });

  it('turns minutes into hours', () => {
    expect(formatDuration(60)).toBe('1 hour');
    expect(formatDuration(61)).toBe('1 hour 1 minute');
    expect(formatDuration(90)).toBe('1 hour 30 minutes');
    expect(formatDuration(120)).toBe('2 hours');
    expect(formatDuration(1439)).toBe('23 hours 59 minutes');
  });

  it('turns hours into days, with at most two units', () => {
    expect(formatDuration(1440)).toBe('1 day');
    expect(formatDuration(1500)).toBe('1 day 1 hour');
    expect(formatDuration(2880)).toBe('2 days');
    expect(formatDuration(1440 + 25)).toBe('1 day');
    expect(formatDuration(1440 + 40)).toBe('1 day 1 hour');
    expect(formatDuration(2 * 1440 + 23 * 60 + 40)).toBe('3 days');
    expect(formatDuration(525_600)).toBe('365 days');
  });

  it('never shows less than a minute', () => {
    expect(formatDuration(0.2)).toBe('1 minute');
  });
});

describe('estimateText', () => {
  it('is a sentence about roughly how long it takes', () => {
    expect(estimateText(10)).toBe('It should take about 10 minutes');
    expect(estimateText(90)).toBe('It should take about 1 hour 30 minutes');
    expect(estimateText(1)).toBe('It should take about 1 minute');
  });

  it('is nothing without a usable estimate', () => {
    for (const none of [null, undefined, 0, -3, NaN, Infinity, 0.5]) {
      expect(estimateText(none)).toBeNull();
    }
  });
});
