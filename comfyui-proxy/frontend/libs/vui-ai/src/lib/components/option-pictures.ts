import { MediaKind, PublicTask, TaskOption } from '@vui/ui';

/** An own property only, so a value named "constructor" or "__proto__" finds nothing. */
export function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/**
 * The text a value of an option is stored under, written by the same rules as the server
 * (task-option-images.ts): a switch is "true" or "false", a number is printed the way JavaScript
 * prints it ("5", "0.5": 0.50 and 1.0 are "0.5" and "1"), a choice or a text is itself.
 * Null when there is no usable value (nothing chosen yet, an empty box, not a number).
 */
export function optionValueKey(
  type: TaskOption['type'],
  value: unknown
): string | null {
  if (value === null || value === undefined) return null;
  switch (type) {
    case 'bool':
      return value === true ? 'true' : value === false ? 'false' : null;
    case 'int':
    case 'float': {
      const text = typeof value === 'number' ? String(value) : String(value).trim();
      if (text === '') return null;
      const n = Number(text);
      return Number.isFinite(n) ? String(n) : null;
    }
    default: {
      const text = String(value);
      return text === '' ? null : text;
    }
  }
}

/** The example picture of the value the user has chosen for an option; null shows nothing. */
export function optionPicture(
  task: Pick<PublicTask, 'optionImages'>,
  option: Pick<TaskOption, 'name' | 'type'>,
  value: unknown
): string | null {
  const key = optionValueKey(option.type, value);
  const pictures = task.optionImages?.[option.name];
  if (key === null || !pictures || !hasOwn(pictures, key)) return null;
  return pictures[key] ?? null;
}

/** One value of an option as the examples popover lists it. */
export interface OptionChoice {
  /** The value to give back to the form when the user taps it. */
  value: string | number | boolean;
  label: string;
  /** Text key of the value, as the pictures are stored under. */
  key: string;
  picture: string | null;
  /** Whether the picture is an image or a video. */
  kind: MediaKind;
}

/**
 * The values the examples popover lists, each with its picture or null. A switch has both
 * values and a choice has all of its values, so a value without a picture gets a placeholder.
 * A number or a text has no fixed list: only the values that have a picture are listed.
 */
export function optionChoices(
  option: Pick<TaskOption, 'type' | 'values'>,
  pictures: Record<string, string> | undefined,
  kinds?: Record<string, MediaKind>
): OptionChoice[] {
  const pictureOf = (key: string) =>
    pictures && hasOwn(pictures, key) ? pictures[key] : null;
  const kindOf = (key: string): MediaKind =>
    kinds && hasOwn(kinds, key) ? kinds[key] : 'image';

  if (option.type === 'bool') {
    return [
      { value: true, label: 'On', key: 'true', picture: pictureOf('true'), kind: kindOf('true') },
      { value: false, label: 'Off', key: 'false', picture: pictureOf('false'), kind: kindOf('false') },
    ];
  }
  if (option.type === 'enum') {
    return (option.values ?? []).map((value) => ({
      value,
      label: String(value),
      key: String(value),
      picture: pictureOf(String(value)),
      kind: kindOf(String(value)),
    }));
  }
  const numeric = option.type === 'int' || option.type === 'float';
  const keys = Object.keys(pictures ?? {}).filter((key) => pictureOf(key));
  if (numeric) keys.sort((a, b) => Number(a) - Number(b));
  return keys.map((key) => ({
    value: numeric ? Number(key) : key,
    label: key,
    key,
    picture: pictureOf(key),
    kind: kindOf(key),
  }));
}
