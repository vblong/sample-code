import {
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import {
  AuthService,
  ConfirmationDialogComponent,
  ImageUploaderComponent,
  MediaKind,
  MediaViewerComponent,
  NotificationService,
  OrderService,
  OrderStatus,
  PublicTask,
  SessionUserStore,
  TaskInputSlot,
  TaskOption,
  TaskOrderOutput,
  TaskOrderService,
  VuiModule,
} from '@vui/ui';
import { lastValueFrom } from 'rxjs';
import {
  acceptFor,
  dataUrlToBlob,
  defaultOptionValues,
  fileProblem,
  hasEnoughTokens,
  missingInput,
  totalCost,
} from '../task-order.utils';
import { estimateText } from '../../../task-duration';
import { OptionExamplesComponent } from '../option-examples/option-examples.component';
import { TaskMediaComponent } from '../../../task-media/task-media.component';

export type OrderPhase = 'idle' | 'submitting' | 'running' | 'done' | 'failed';

/** A file picked for a video or audio slot, with a url to preview it. */
interface PickedFile {
  blob: Blob;
  previewUrl: string;
}

/** Order page of one task: the inputs the workflow needs, its options and the result. */
@Component({
  selector: 'lib-task-order',
  imports: [VuiModule, ImageUploaderComponent, MediaViewerComponent, OptionExamplesComponent, TaskMediaComponent],
  templateUrl: './task-order.component.html',
  styleUrl: './task-order.component.scss',
})
export class TaskOrderComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(TaskOrderService);
  private readonly orderService = inject(OrderService);
  private readonly authService = inject(AuthService);
  private readonly sessionUserStore = inject(SessionUserStore);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  /** How often a running order is checked. */
  protected pollIntervalMs = 10_000;

  readonly acceptFor = acceptFor;

  task = signal<PublicTask | null>(null);
  loading = signal(true);
  notFound = signal(false);

  files = signal<Record<string, Blob | undefined>>({});
  picked = signal<Record<string, PickedFile | undefined>>({});
  slotErrors = signal<Record<string, string | undefined>>({});
  values = signal<Record<string, unknown>>({});

  phase = signal<OrderPhase>('idle');
  progress = signal(0);
  failReason = signal('');
  outputs = signal<TaskOrderOutput[]>([]);
  orderId = signal<string | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  cost = computed(() => {
    const task = this.task();
    return task ? totalCost(task, this.values()) : 0;
  });

  /** Visitors can fill in an order; they are asked to log in when they press Generate. */
  isLoggedIn = computed(() => this.sessionUserStore.user.isLoggedIn());

  /** An admin gets a shortcut to the task editor. The server checks the role again on every admin call. */
  isAdmin = computed(() => this.sessionUserStore.user().role === 'admin');

  /** A visitor has no tokens yet, so the balance only holds an order back for a logged in user. */
  enoughTokens = computed(() => {
    const task = this.task();
    if (!task) return false;
    if (!this.isLoggedIn()) return true;
    return hasEnoughTokens(
      this.cost(),
      task.isPremium,
      this.sessionUserStore.currentTokens()
    );
  });

  /** Why the button is disabled, empty when the order can be sent. */
  hint = computed(() => {
    const task = this.task();
    if (!task) return '';
    const missing = missingInput(task.inputs, this.files());
    if (missing) return missing;
    if (!this.enoughTokens()) {
      return task.isPremium
        ? 'Not enough premium tokens'
        : 'Not enough tokens';
    }
    return '';
  });

  busy = computed(
    () => this.phase() === 'submitting' || this.phase() === 'running'
  );
  canSubmit = computed(() => !this.busy() && !this.hint());

  /** What the user gets: the final files first, then previews and extras. */
  finalOutputs = computed(() => this.outputs().filter((o) => o.role === 'final'));
  otherOutputs = computed(() => this.outputs().filter((o) => o.role !== 'final'));

  /** "It should take about 10 minutes": fixed text, it does not follow the progress of the order. */
  estimate = computed(() => estimateText(this.task()?.estimatedMinutes));

  /** The example pictures of the task, to show what it does. */
  examples = computed(() => {
    const task = this.task();
    const list: { kind: 'before' | 'after'; label: string; url: string; media: MediaKind | null | undefined }[] = [];
    if (task?.beforeImageUrl) {
      list.push({ kind: 'before', label: 'Before', url: task.beforeImageUrl, media: task.beforeMediaKind });
    }
    if (task?.afterImageUrl) {
      list.push({ kind: 'after', label: 'After', url: task.afterImageUrl, media: task.afterMediaKind });
    }
    return list;
  });
  exampleKind = signal<'before' | 'after'>('after');
  /** The picture on show: the chosen one, or the only one there is. */
  example = computed(() => {
    const list = this.examples();
    return list.find((e) => e.kind === this.exampleKind()) ?? list[0] ?? null;
  });

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.service.list().subscribe({
      next: (tasks) => {
        const task = tasks.find((t) => t.id === id) ?? null;
        this.loading.set(false);
        if (!task) {
          this.notFound.set(true);
          return;
        }
        this.task.set(task);
        this.values.set(defaultOptionValues(task.options));
        this.resume();
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
    for (const file of Object.values(this.picked())) {
      if (file) URL.revokeObjectURL(file.previewUrl);
    }
  }

  onImagePicked(input: TaskInputSlot, dataUrl: string) {
    this.setFile(input.slot, dataUrlToBlob(dataUrl));
  }

  onFilePicked(input: TaskInputSlot, event: Event) {
    const element = event.target as HTMLInputElement;
    const file = element.files?.[0];
    element.value = '';
    if (!file) return;
    const problem = fileProblem(file, input.kind);
    this.slotErrors.update((e) => ({ ...e, [input.slot]: problem ?? undefined }));
    if (problem) return;
    const previous = this.picked()[input.slot];
    if (previous) URL.revokeObjectURL(previous.previewUrl);
    this.picked.update((p) => ({
      ...p,
      [input.slot]: { blob: file, previewUrl: URL.createObjectURL(file) },
    }));
    this.setFile(input.slot, file);
  }

  onOptionChanged(name: string, value: unknown) {
    this.values.update((v) => ({ ...v, [name]: value }));
  }

  /** The price of a switch option, 0 when it is free or priced per value. */
  flatCost(option: TaskOption): number {
    return typeof option.extraTokenCost === 'number'
      ? option.extraTokenCost
      : 0;
  }

  /** The label of one choice of an enum option, with its price when it has one. */
  choiceLabel(option: TaskOption, value: string | number): string {
    const cost = option.extraTokenCost;
    const extra =
      cost !== null && typeof cost === 'object' ? cost[String(value)] : 0;
    return extra ? `${value} (+${extra} tokens)` : String(value);
  }

  async onSubmit() {
    const task = this.task();
    if (!task || !this.canSubmit()) return;
    if (!this.isLoggedIn()) {
      this.askToLogin();
      return;
    }
    this.phase.set('submitting');
    this.failReason.set('');
    this.outputs.set([]);
    this.progress.set(0);
    try {
      const files: Record<string, Blob> = {};
      for (const [slot, blob] of Object.entries(this.files())) {
        if (blob) files[slot] = blob;
      }
      const created = await lastValueFrom(
        this.service.createOrder(task.id, files, this.optionsToSend(task))
      );
      this.orderId.set(created.orderId);
      this.phase.set('running');
      this.authService.me().subscribe();
      this.router.navigate([], {
        queryParams: { order: created.orderId },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      this.poll();
    } catch (err: unknown) {
      this.phase.set('idle');
      // The login ran out while the page was open: log in again, nothing was charged.
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        this.askToLogin();
        return;
      }
      this.notification.showHttpErrorResponse(err as never);
    }
  }

  /** Offers the login page, and brings the user back to this task afterwards. */
  private askToLogin() {
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          title: 'Log in to generate',
          description:
            'You need to be logged in to generate. Log in now? You come back to this page afterwards.',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.router.navigate(['/login'], {
          queryParams: { returnUrl: this.router.url.split('?')[0] },
        });
      });
  }

  onReset() {
    this.phase.set('idle');
    this.orderId.set(null);
    this.outputs.set([]);
    this.failReason.set('');
    this.router.navigate([], {
      queryParams: { order: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private setFile(slot: string, blob: Blob) {
    this.files.update((f) => ({ ...f, [slot]: blob }));
  }

  /** Only options the task has, so a stale value can never reach the server. */
  private optionsToSend(task: PublicTask): Record<string, unknown> {
    const values = this.values();
    const result: Record<string, unknown> = {};
    for (const option of task.options) {
      if (values[option.name] !== undefined) {
        result[option.name] = values[option.name];
      }
    }
    return result;
  }

  /** Picks the order up again after a page reload. */
  private resume() {
    const id = this.route.snapshot.queryParamMap.get('order');
    if (!id) return;
    this.orderId.set(id);
    this.phase.set('running');
    this.poll();
  }

  private async poll() {
    const id = this.orderId();
    if (!id || this.destroyed) return;
    try {
      const response = (await lastValueFrom(
        this.orderService.getOrders([id])
      )) as { orders?: { status: OrderStatus; options?: string }[] };
      if (this.destroyed || this.orderId() !== id) return;
      const order = response?.orders?.[0];
      if (!order) {
        this.fail('This order could not be found');
        return;
      }
      const options = parseOptions(order.options);
      if (order.status === OrderStatus.DECLINE) {
        this.fail(
          typeof options['declineReason'] === 'string'
            ? options['declineReason']
            : 'The order could not be completed. Your tokens were refunded.'
        );
        return;
      }
      if (
        order.status === OrderStatus.OFFER ||
        order.status === OrderStatus.COMPLETE
      ) {
        await this.finish(id);
        return;
      }
      const progress = Number(options['progress'] ?? 0);
      this.progress.set(Math.round(progress * 100));
    } catch (err: unknown) {
      this.notification.showHttpErrorResponse(err as never);
    }
    this.timer = setTimeout(() => this.poll(), this.pollIntervalMs);
  }

  private async finish(id: string) {
    try {
      const outputs = await lastValueFrom(this.service.getOutputs(id));
      this.outputs.set(outputs);
      this.phase.set('done');
      this.authService.me().subscribe();
    } catch (err: unknown) {
      this.notification.showHttpErrorResponse(err as never);
      this.timer = setTimeout(() => this.finish(id), this.pollIntervalMs);
    }
  }

  private fail(reason: string) {
    this.failReason.set(reason);
    this.phase.set('failed');
    this.authService.me().subscribe();
  }
}

function parseOptions(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
