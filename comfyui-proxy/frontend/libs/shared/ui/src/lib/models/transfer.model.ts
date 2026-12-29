import { NodeClassLoaderKind } from './workflow.model';

/**
 * The file that moves workflows, tasks and allowed node classes from one environment to another.
 * The app only reads and writes it as a whole; the server validates the contents.
 */
export interface TransferBundle {
  format: string;
  formatVersion: number;
  exportedAt: string;
  nodeClasses: unknown[];
  workflows: unknown[];
  tasks: unknown[];
}

export interface TransferExportRequest {
  /** Workflow keys. */
  workflows: string[];
  /** Task ids. */
  tasks: number[];
  /** Ids of node classes allowed in the app. */
  nodeClasses: number[];
  /** Also export the workflow of each task, and the node classes each workflow uses. */
  withDependencies: boolean;
}

export type TransferNodeClassStatus =
  | 'new'
  | 'exists'
  | 'differs'
  | 'builtIn'
  | 'environment';

export interface TransferNodeClassPlan {
  className: string;
  loaderKind: NodeClassLoaderKind | null;
  note: string | null;
  status: TransferNodeClassStatus;
  defaultSelected: boolean;
}

export type TransferWorkflowStatus = 'new' | 'changed' | 'unchanged' | 'invalid';

export interface TransferWorkflowPlan {
  key: string;
  /** The version in the file was exported from. */
  sourceVersion: number;
  status: TransferWorkflowStatus;
  /** The version of this environment that the file is compared with. */
  currentVersion: number | null;
  errors: string[];
  defaultSelected: boolean;
}

export type TransferTaskStatus = 'new' | 'exists';

export interface TransferTaskPlan {
  name: string;
  workflowKey: string | null;
  status: TransferTaskStatus;
  warnings: string[];
  defaultSelected: boolean;
}

/** What importing a file would do here. */
export interface TransferPlan {
  exportedAt: string;
  nodeClasses: TransferNodeClassPlan[];
  workflows: TransferWorkflowPlan[];
  tasks: TransferTaskPlan[];
}

export interface TransferImportRequest {
  bundle: TransferBundle;
  selection: {
    nodeClasses: string[];
    workflows: string[];
    tasks: string[];
  };
  /** Make the imported workflow versions the active ones; one that would break a task stays inactive. */
  activateWorkflows: boolean;
}

export interface TransferResult {
  kind: 'nodeClass' | 'workflow' | 'task';
  name: string;
  outcome: 'created' | 'skipped' | 'failed';
  detail?: string;
  version?: number;
  taskId?: number;
}
