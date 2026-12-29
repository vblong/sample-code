export type TaskFileKind = 'image' | 'video' | 'audio';

/** One file the user has to upload; `slot` is the name of the multipart field. */
export interface TaskInputSlot {
  slot: string;
  kind: TaskFileKind;
  label: string;
  required: boolean;
}

/** A choice the user may make on top of the task (an extra such as better lighting). */
/** { option name: { value as text: link to its example picture } }; the text is the value as the server writes it (see optionValueKey). */
export type OptionImages = Record<string, Record<string, string>>;

/** { option name: { value as text: whether its example is an image or a video } }; a value missing here is an image. */
export type OptionMediaKinds = Record<string, Record<string, MediaKind>>;

export interface TaskOption {
  name: string;
  type: 'bool' | 'int' | 'float' | 'string' | 'enum';
  label: string;
  default: unknown;
  required: boolean;
  values: (string | number)[] | null;
  min: number | null;
  max: number | null;
  maxLength: number | null;
  /** A number for a bool option, or an object keyed by value for an enum. */
  extraTokenCost: number | Record<string, number> | null;
}

export interface TaskOutputInfo {
  name: string;
  kind: 'image' | 'video' | 'audio' | 'file';
  role: 'final' | 'preview' | 'extra';
}

/** Whether an example picture of a task is an image or a video (mp4, webm). */
export type MediaKind = 'image' | 'video';

/** What a user sees of a task. Presets and the workflow are never sent to users. */
export interface PublicTask {
  id: number;
  name: string;
  description: string | null;
  category: string;
  sortOrder: number;
  /** Signed, expiring links; they change on every request. */
  beforeImageUrl: string | null;
  afterImageUrl: string | null;
  /** Whether each picture is an image or a video (mp4, webm); missing means an image. */
  beforeMediaKind?: MediaKind | null;
  afterMediaKind?: MediaKind | null;
  isPremium: boolean;
  tokenCost: number;
  /** A rough idea of how long a run takes, in minutes; null when the admin gave none. Never a countdown. */
  estimatedMinutes: number | null;
  /** True for a task that only admins can see (test mode); users never receive one. */
  isTest: boolean;
  inputs: TaskInputSlot[];
  options: TaskOption[];
  /** Example pictures for values of the options (signed links); a value without one is not listed. */
  optionImages?: OptionImages;
  optionMediaKinds?: OptionMediaKinds;
  outputs: TaskOutputInfo[];
}

export interface CreatedTaskOrder {
  orderId: string;
  status: string;
  cost: { free: number; premium: number };
  balance: { free_coins: number; available_coins: number };
}

export interface TaskOrderOutput {
  name: string;
  kind: 'image' | 'video' | 'audio' | 'file';
  role: 'final' | 'preview' | 'extra';
  index: number;
  url: string;
}

/** A task as the admin sees it. */
export interface AdminTask {
  id: number;
  name: string;
  description: string | null;
  category: string;
  sortOrder: number;
  /** Signed, expiring links; they change on every request. */
  beforeImageUrl: string | null;
  afterImageUrl: string | null;
  /** Whether each picture is an image or a video (mp4, webm); missing means an image. */
  beforeMediaKind?: MediaKind | null;
  afterMediaKind?: MediaKind | null;
  workflowKey: string | null;
  activeVersion: number | null;
  presets: Record<string, unknown>;
  /** Example pictures for values of the options (signed links, new on every request). */
  optionImages?: OptionImages;
  optionMediaKinds?: OptionMediaKinds;
  isPremium: boolean;
  tokenCost: number;
  estimatedMinutes: number | null;
  visibility: TaskVisibility;
  /** Why the task cannot be ordered, empty when its configuration is fine. */
  issues: string[];
  /** Ready for users: live and nothing is wrong. A test task is not ready in this sense. */
  isReady: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

/** The task params of a workflow: what the admin fills in as presets. */
export interface PresetField {
  name: string;
  type: 'bool' | 'int' | 'float' | 'string' | 'enum' | 'image' | 'video' | 'audio';
  label: string;
  default: unknown;
  required: boolean;
  values: (string | number)[] | null;
  min: number | null;
  max: number | null;
  maxLength: number | null;
}

/** What a workflow offers to a task. */
export interface WorkflowForTask {
  key: string;
  version: number;
  inputs: TaskInputSlot[];
  options: TaskOption[];
  presetSchema: PresetField[];
  outputs: TaskOutputInfo[];
}

export interface AdminTaskDetail extends AdminTask {
  workflow: WorkflowForTask | null;
}

export type TaskImageKind = 'before' | 'after';

/** hidden: nobody sees the task, test: only admins, live: every user. */
export type TaskVisibility = 'hidden' | 'test' | 'live';

/** The fields an admin can send; on update only the changed ones are needed. The before and after images are not part of it: they have their own upload. */
export interface TaskInput {
  name: string;
  description: string | null;
  category: string;
  sortOrder: number;
  workflowKey: string | null;
  presets: Record<string, unknown>;
  isPremium: boolean;
  tokenCost: number;
  estimatedMinutes: number | null;
  visibility: TaskVisibility;
}
