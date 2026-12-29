import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AdminTask,
  AdminTaskDetail,
  ConfirmationDialogComponent,
  MediaKind,
  NotificationService,
  TaskAdminService,
  TaskImageKind,
  TaskInput,
  VuiModule,
  WorkflowAdminService,
  WorkflowForTask,
  WorkflowSummary,
} from '@vui/ui';
import { lastValueFrom } from 'rxjs';
import {
  defaultPresetForm,
  emptyTaskForm,
  formToPresets,
  formToTaskInput,
  isVideoFile,
  MAX_ESTIMATED_MINUTES,
  PresetForm,
  presetsToForm,
  TASK_MEDIA_ACCEPT,
  TaskForm,
  taskMediaProblem,
  taskToForm,
  VISIBILITY_OPTIONS,
} from '../task-editor.utils';
import { estimateText } from '../../../task-duration';
import { TaskMediaComponent } from '../../../task-media/task-media.component';
import { OptionPicturesComponent } from './option-pictures.component';

interface PendingImage {
  file: File;
  preview: string;
}

@Component({
  selector: 'lib-task-editor',
  imports: [VuiModule, OptionPicturesComponent, TaskMediaComponent],
  templateUrl: './task-editor.component.html',
  styleUrl: './task-editor.component.scss',
})
export class TaskEditorComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly tasks = inject(TaskAdminService);
  private readonly workflowService = inject(WorkflowAdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  id = signal<number | null>(null);
  isNew = computed(() => this.id() === null);
  loading = signal(false);
  saving = signal(false);
  errors = signal<string[]>([]);

  readonly imageSlots: { kind: TaskImageKind; label: string }[] = [
    { kind: 'before', label: 'Before' },
    { kind: 'after', label: 'After' },
  ];
  readonly visibilityOptions = VISIBILITY_OPTIONS;
  readonly mediaAccept = TASK_MEDIA_ACCEPT;

  /** What the chosen state means, shown under the select. */
  visibilityHint(): string {
    return (
      VISIBILITY_OPTIONS.find((o) => o.value === this.form.visibility)?.hint ?? ''
    );
  }

  /** The picture that is being uploaded or removed right now. */
  imageBusy = signal<TaskImageKind | null>(null);
  /** Pictures picked while the task does not exist yet; they are uploaded right after the first save. */
  pendingImages = signal<Partial<Record<TaskImageKind, PendingImage>>>({});
  /** The saved task, for its status and issues. */
  task = signal<AdminTask | null>(null);
  workflows = signal<WorkflowSummary[]>([]);
  /** What the chosen workflow asks for, when it has an active version. */
  workflow = signal<WorkflowForTask | null>(null);
  workflowLoading = signal(false);

  form: TaskForm = emptyTaskForm();
  presetForm: PresetForm = {};
  /** Presets are only sent when they changed, so an unrelated edit works on a task with old presets. */
  presetsTouched = false;

  /** The most a user can pay: the price plus every extra at its highest. */
  maxCost = computed(() => {
    const workflow = this.workflow();
    const base = Number(this.costText()) || 0;
    if (!workflow) return base;
    const extras = workflow.options.reduce((sum, option) => {
      const cost = option.extraTokenCost;
      if (cost === null) return sum;
      return sum + (typeof cost === 'number' ? cost : Math.max(0, ...Object.values(cost)));
    }, 0);
    return base + extras;
  });
  private readonly costText = signal('0');

  ngOnDestroy() {
    this.releasePreviews(this.pendingImages());
  }

  private releasePreviews(images: Partial<Record<TaskImageKind, PendingImage>>) {
    for (const image of Object.values(images)) URL.revokeObjectURL(image.preview);
  }

  /** What the slot shows: the picked file of a new task, else the saved picture. */
  imageSrc(kind: TaskImageKind): string | null {
    const pending = this.pendingImages()[kind];
    if (pending) return pending.preview;
    const task = this.task();
    return (kind === 'before' ? task?.beforeImageUrl : task?.afterImageUrl) ?? null;
  }

  /** Whether the picture of the slot is an image or a video. */
  imageMediaKind(kind: TaskImageKind): MediaKind {
    const pending = this.pendingImages()[kind];
    if (pending) return isVideoFile(pending.file) ? 'video' : 'image';
    const task = this.task();
    return (kind === 'before' ? task?.beforeMediaKind : task?.afterMediaKind) ?? 'image';
  }

  onImagePicked(kind: TaskImageKind, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // So that picking the same file again still fires a change.
    input.value = '';
    if (!file) return;

    const problem = taskMediaProblem(file);
    if (problem) {
      this.notification.show(problem);
      return;
    }

    const id = this.id();
    if (id === null) {
      const old = this.pendingImages()[kind];
      if (old) URL.revokeObjectURL(old.preview);
      this.pendingImages.update((all) => ({
        ...all,
        [kind]: { file, preview: URL.createObjectURL(file) },
      }));
      return;
    }
    this.changeImage(kind, this.tasks.uploadImage(id, kind, file));
  }

  removeImage(kind: TaskImageKind) {
    const id = this.id();
    if (id === null) {
      const old = this.pendingImages()[kind];
      if (old) URL.revokeObjectURL(old.preview);
      this.pendingImages.update(({ [kind]: _removed, ...rest }) => rest);
      return;
    }
    this.changeImage(kind, this.tasks.removeImage(id, kind));
  }

  onOptionImagesUpdated(detail: AdminTaskDetail) {
    this.task.set(detail);
  }

  private changeImage(kind: TaskImageKind, request: ReturnType<TaskAdminService['removeImage']>) {
    this.imageBusy.set(kind);
    request.subscribe({
      next: (detail) => {
        this.imageBusy.set(null);
        this.task.set(detail);
        this.notification.showSaved();
      },
      error: (err) => {
        this.imageBusy.set(null);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  /** Uploads the pictures picked before the first save; a failure is reported and the others go on. */
  private async uploadPendingImages(id: number) {
    const pending = this.pendingImages();
    for (const [kind, image] of Object.entries(pending) as [TaskImageKind, PendingImage][]) {
      try {
        await lastValueFrom(this.tasks.uploadImage(id, kind, image.file));
      } catch (err) {
        this.notification.showHttpErrorResponse(err);
      }
    }
    this.releasePreviews(pending);
    this.pendingImages.set({});
  }

  ngOnInit() {
    this.workflowService.list().subscribe({
      next: (workflows) => this.workflows.set(workflows),
      error: (err) => this.notification.showHttpErrorResponse(err),
    });

    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (Number.isInteger(id) && id > 0) {
      this.id.set(id);
      this.load(id);
    }
  }

  private load(id: number) {
    this.loading.set(true);
    this.tasks.get(id).subscribe({
      next: (detail) => {
        this.task.set(detail);
        this.form = taskToForm(detail);
        this.costText.set(this.form.tokenCost);
        this.workflow.set(detail.workflow);
        this.presetForm = detail.workflow
          ? presetsToForm(detail.workflow.presetSchema, detail.presets)
          : {};
        this.presetsTouched = false;
        this.errors.set([]);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
        this.router.navigate(['/admin/tasks']);
      },
    });
  }

  onCostChange(value: string) {
    this.form.tokenCost = value;
    this.costText.set(value);
  }

  /** What users will read for the minutes typed so far; null while the field is empty or not a valid number. */
  estimatePreview(): string | null {
    const text = this.form.estimatedMinutes.trim();
    if (!/^\d+$/.test(text)) return null;
    const minutes = Number(text);
    return minutes <= MAX_ESTIMATED_MINUTES ? estimateText(minutes) : null;
  }

  /** Loads the task params of the new workflow and keeps the values of params it shares. */
  onWorkflowChange(key: string) {
    this.form.workflowKey = key;
    this.presetsTouched = true;
    if (!key) {
      this.workflow.set(null);
      this.presetForm = {};
      return;
    }
    this.workflowLoading.set(true);
    this.tasks.describeWorkflow(key).subscribe({
      next: (workflow) => {
        this.workflowLoading.set(false);
        this.workflow.set(workflow);
        const defaults = defaultPresetForm(workflow.presetSchema);
        const kept: PresetForm = {};
        for (const name of Object.keys(defaults)) {
          const old = this.presetForm[name];
          kept[name] = old !== undefined ? old : (defaults[name] as string | boolean);
        }
        this.presetForm = kept;
      },
      error: (err) => {
        this.workflowLoading.set(false);
        this.workflow.set(null);
        this.presetForm = {};
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  selectable(workflow: WorkflowSummary) {
    return workflow.activeVersion !== null;
  }

  save() {
    const { input, errors } = formToTaskInput(this.form);
    const workflow = this.workflow();
    const savedKey = this.task()?.workflowKey ?? '';
    const workflowChanged = this.form.workflowKey !== savedKey;

    let presets: Record<string, unknown> | undefined;
    if (this.form.workflowKey && workflow) {
      const result = formToPresets(workflow.presetSchema, this.presetForm);
      errors.push(...result.errors);
      if (workflowChanged || this.presetsTouched || this.isNew()) {
        presets = result.presets;
      }
    } else if (this.form.workflowKey && !workflow && workflowChanged) {
      errors.push('The workflow has no active version');
    }

    if (!input || errors.length) {
      this.errors.set(errors);
      return;
    }
    const body: Partial<TaskInput> = { ...input, ...(presets ? { presets } : {}) };

    this.errors.set([]);
    this.saving.set(true);
    const id = this.id();
    const request =
      id === null
        ? this.tasks.create({ ...body, name: input.name })
        : this.tasks.update(id, body);
    request.subscribe({
      next: (saved) => {
        this.notification.showSaved();
        if (id !== null) {
          this.saving.set(false);
          this.load(id);
          return;
        }
        const finish = () => {
          this.saving.set(false);
          this.router.navigate(['/admin/tasks/edit', saved.id]);
        };
        if (Object.keys(this.pendingImages()).length === 0) finish();
        else void this.uploadPendingImages(saved.id).then(finish);
      },
      error: (err) => {
        this.saving.set(false);
        this.errors.set(err?.error?.errors ?? []);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  onDelete() {
    const id = this.id();
    if (id === null) return;
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          title: `Delete task "${this.form.name}"?`,
          description:
            'Users no longer see it. Orders that are still open for it are declined and refunded.',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.tasks.delete(id).subscribe({
          next: (result) => {
            this.notification.show(
              result.pendingOrders > 0
                ? `Deleted. ${result.pendingOrders} open order(s) will be declined and refunded.`
                : 'Deleted',
              undefined,
              result.pendingOrders > 0 ? 6000 : undefined
            );
            this.router.navigate(['/admin/tasks']);
          },
          error: (err) => this.notification.showHttpErrorResponse(err),
        });
      });
  }
}
