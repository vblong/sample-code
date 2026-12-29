import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MatChipListbox } from '@angular/material/chips';
import {
  MediaKind,
  NotificationService,
  PublicTask,
  TaskOrderService,
  VuiModule,
} from '@vui/ui';
import { categoryFilters, groupByCategory, matchesSearch } from '../task-order.utils';
import { TaskMediaComponent } from '../../../task-media/task-media.component';

/** The catalogue users pick a task from. */
@Component({
  selector: 'lib-task-list',
  imports: [VuiModule, TaskMediaComponent],
  templateUrl: './task-list.component.html',
  styleUrl: './task-list.component.scss',
})
export class TaskListComponent implements OnInit {
  private readonly service = inject(TaskOrderService);
  private readonly notification = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  tasks = signal<PublicTask[]>([]);
  loading = signal(true);
  term = signal('');

  // The chosen category lives in the address (?category=people), so going back from a task
  // keeps the filter and a filtered list can be shared.
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  /** The category chips, with how many tasks of each match the search. */
  filters = computed(() => categoryFilters(this.tasks(), this.term()));

  /** The chosen category, or null for all. A name that no task has (an old link) counts as all. */
  selected = computed(() => {
    const name = this.query().get('category');
    return name && this.filters().some((f) => f.name === name) ? name : null;
  });

  categories = computed(() => {
    const selected = this.selected();
    return groupByCategory(
      this.tasks().filter((t) => matchesSearch(t, this.term()))
    ).filter((group) => !selected || group.name === selected);
  });

  ngOnInit() {
    this.service.list().subscribe({
      next: (tasks) => {
        this.tasks.set(tasks);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.notification.showHttpErrorResponse(err);
      },
    });
  }

  /** Shows one category, or all of them with null. */
  selectCategory(name: string | null) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { category: name },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /**
   * A chip listbox lets the chosen chip be switched off by clicking it again. That means "all",
   * and when all was already chosen the chip is put back on, so one is always chosen.
   */
  onFilterChange(listbox: MatChipListbox, value: string | undefined) {
    const name = value || null;
    if (name === this.selected()) listbox.value = name ?? '';
    else this.selectCategory(name);
  }

  /** The picture on the card: the "after" example, or the "before" one when that is all there is. */
  cover(task: PublicTask): string | null {
    return task.afterImageUrl ?? task.beforeImageUrl;
  }

  /** Whether the cover is an image or a video. */
  coverKind(task: PublicTask): MediaKind | null | undefined {
    return task.afterImageUrl ? task.afterMediaKind : task.beforeMediaKind;
  }

  /** The picture that replaces the cover on hover. Only when there are two pictures to switch between. */
  hoverCover(task: PublicTask): string | null {
    return task.afterImageUrl && task.beforeImageUrl ? task.beforeImageUrl : null;
  }
}
