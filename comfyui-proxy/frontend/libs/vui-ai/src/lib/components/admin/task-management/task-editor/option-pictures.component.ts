import { Component, computed, inject, input, output, signal } from '@angular/core';
import {
  AdminTaskDetail,
  MediaKind,
  NotificationService,
  OptionImages,
  OptionMediaKinds,
  TaskAdminService,
  TaskOption,
  VuiModule,
} from '@vui/ui';
import { hasOwn, optionValueKey } from '../../../option-pictures';
import { TaskMediaComponent } from '../../../task-media/task-media.component';
import { taskMediaProblem, TASK_MEDIA_ACCEPT } from '../task-editor.utils';

interface OptionGroup {
  option: TaskOption;
  /** The values that can have a picture. */
  values: string[];
  /** Numbers and texts have no fixed list, so the admin types the value to give a picture to. */
  freeform: boolean;
}

/** Example pictures for the values of the options of a saved task. */
@Component({
  selector: 'lib-option-pictures',
  imports: [VuiModule, TaskMediaComponent],
  templateUrl: './option-pictures.component.html',
  styleUrl: './option-pictures.component.scss',
})
export class OptionPicturesComponent {
  private readonly tasks = inject(TaskAdminService);
  private readonly notification = inject(NotificationService);

  taskId = input.required<number>();
  options = input.required<TaskOption[]>();
  images = input<OptionImages | undefined>(undefined);
  kinds = input<OptionMediaKinds | undefined>(undefined);
  readonly accept = TASK_MEDIA_ACCEPT;
  /** The task as the server returned it after a picture was set or removed. */
  updated = output<AdminTaskDetail>();

  /** The value being uploaded or removed right now, as "param/value". */
  busy = signal<string | null>(null);
  /** What the admin typed in the box that adds a value, by option name. */
  typed = signal<Record<string, string>>({});

  groups = computed<OptionGroup[]>(() =>
    this.options().map((option) => {
      const pictured = Object.keys(this.picturesOf(option.name));
      if (option.type === 'bool') {
        return { option, values: ['true', 'false'], freeform: false };
      }
      if (option.type === 'enum') {
        return { option, values: (option.values ?? []).map(String), freeform: false };
      }
      return { option, values: pictured, freeform: true };
    })
  );

  picture(param: string, value: string): string | null {
    const pictures = this.picturesOf(param);
    return hasOwn(pictures, value) ? pictures[value] : null;
  }

  isBusy(param: string, value: string) {
    return this.busy() === `${param}/${value}`;
  }

  mediaKind(param: string, value: string): MediaKind {
    const all = this.kinds();
    const kinds = all && hasOwn(all, param) ? all[param] : undefined;
    return kinds && hasOwn(kinds, value) ? kinds[value] : 'image';
  }

  setTyped(param: string, text: string) {
    this.typed.update((all) => ({ ...all, [param]: text }));
  }

  /** A picture was picked for a value that is listed. */
  onPicked(param: string, value: string, event: Event, afterwards?: () => void) {
    const file = this.takeFile(event);
    if (file) this.upload(param, value, file, afterwards);
  }

  /** A picture was picked for the value typed in the box of a number or a text. */
  onPickedForTyped(option: TaskOption, event: Event) {
    const file = this.takeFile(event);
    if (!file) return;
    const text = this.typed()[option.name] ?? '';
    const value = optionValueKey(option.type, text);
    if (value === null) {
      this.notification.show(
        option.type === 'string' ? 'Type the text first.' : 'Type a number first.'
      );
      return;
    }
    this.upload(option.name, value, file, () => this.setTyped(option.name, ''));
  }

  remove(param: string, value: string) {
    this.run(param, value, this.tasks.removeOptionImage(this.taskId(), param, value));
  }

  private upload(param: string, value: string, file: File, afterwards?: () => void) {
    this.run(
      param,
      value,
      this.tasks.uploadOptionImage(this.taskId(), param, value, file),
      afterwards
    );
  }

  private run(
    param: string,
    value: string,
    request: ReturnType<TaskAdminService['removeOptionImage']>,
    afterwards?: () => void
  ) {
    this.busy.set(`${param}/${value}`);
    request.subscribe({
      next: (detail) => {
        this.busy.set(null);
        afterwards?.();
        this.updated.emit(detail);
        this.notification.showSaved();
      },
      error: (err) => {
        this.busy.set(null);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  /** Takes the picked file and checks it; the problem, if any, is shown. */
  private takeFile(event: Event): File | null {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // So that picking the same file again still fires a change.
    input.value = '';
    if (!file) return null;
    const problem = taskMediaProblem(file);
    if (problem) {
      this.notification.show(problem);
      return null;
    }
    return file;
  }

  private picturesOf(param: string): Record<string, string> {
    const all = this.images();
    return all && hasOwn(all, param) ? all[param] : {};
  }
}
