export interface NavigationItem {
  title: string;
  icon: string;
  link: string;
  badge?: string;
}

// The image editor, video generation, image generator and face swap pages are deprecated: their routes
// still work, but they are no longer offered here.
export const USER_NAVIGATIONS: NavigationItem[] = [
  { title: 'Tasks', icon: 'auto_fix_high', link: '/app/tasks', badge: 'New' },
  { title: 'History', icon: 'history', link: '/app/history' },
];

// The SD model, option and option group pages are deprecated: their routes still work, but they
// are no longer offered here.
export const ADMIN_NAVIGATIONS: NavigationItem[] = [
  { title: 'Admin', icon: 'admin_panel_settings', link: '/admin' },
  { title: 'Workflows', icon: 'account_tree', link: '/admin/workflows' },
  { title: 'Node classes', icon: 'extension', link: '/admin/node-classes' },
  { title: 'Tasks', icon: 'task_alt', link: '/admin/tasks' },
  { title: 'Pricing', icon: 'sell', link: '/admin/pricing' },
  { title: 'Payments', icon: 'receipt_long', link: '/admin/payments' },
  { title: 'Export / import', icon: 'import_export', link: '/admin/transfer' },
  { title: 'All images', icon: 'art_track', link: '/admin/all-generated-images' },
];
