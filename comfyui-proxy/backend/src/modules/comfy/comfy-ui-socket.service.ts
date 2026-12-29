import WebSocket from "ws";

interface ComfyProgressNode {
    value: number;
    max: number;
    state: string;
    node_id: string;
    prompt_id: string;
    display_node_id: string | null;
    real_node_id: string;
}

interface ComfyProgressStateMessage {
    type: "progress_state";
    data: {
        prompt_id: string;
        nodes: Record<string, ComfyProgressNode>;
    };
}

interface CachedProgress {
    progress: number;
    updatedAt: number;
}

export interface ComfyUIWebSocketServiceOptions {
    wsUrl: string;

    /**
     * How often progress is persisted to DB.
     * 5000 = 5 seconds.
     */
    persistIntervalMs?: number;

    /**
     * Called when progress should be persisted.
     */
    onProgress: (promptId: string, progress: number) => Promise<void>;
}

export class ComfyUIWebSocketService {
    private ws: WebSocket | null = null;

    private reconnectTimer: NodeJS.Timeout | null = null;
    private persistTimer: NodeJS.Timeout | null = null;

    private stopped = false;

    private readonly wsUrl: string;
    private readonly persistIntervalMs: number;
    private readonly onProgress: (
        promptId: string,
        progress: number,
    ) => Promise<void>;

    private readonly progressCache = new Map<string, CachedProgress>();

    constructor(options: ComfyUIWebSocketServiceOptions) {
        this.wsUrl = options.wsUrl;
        this.persistIntervalMs = options.persistIntervalMs ?? 5000;
        this.onProgress = options.onProgress;
    }

    /**
     * Start the WebSocket connection and DB persistence loop.
     */
    start(): void {
        if (!this.stopped && this.ws) {
            return;
        }

        this.stopped = false;

        this.connect();

        this.persistTimer = setInterval(() => {
            void this.persistProgress();
        }, this.persistIntervalMs);
    }

    /**
     * Stop everything cleanly.
     */
    stop(): void {
        if (this.stopped && this.ws === null) return;

        this.stopped = true;

        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }

        if (this.persistTimer) {
            clearInterval(this.persistTimer);
            this.persistTimer = null;
        }

        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
    }

    private connect(): void {
        if (this.stopped) {
            return;
        }

        console.log(`[ComfyUI WS] Connecting to ${this.wsUrl}`);

        const ws = new WebSocket(this.wsUrl);

        this.ws = ws;

        ws.on("open", () => {
            console.log("[ComfyUI WS] Connected");
        });

        ws.on("message", (data) => {
            this.handleMessage(data);
        });

        ws.on("error", (error) => {
            console.error("[ComfyUI WS] Error:", error);
        });

        ws.on("close", () => {
            console.warn("[ComfyUI WS] Connection closed");

            if (this.ws === ws) {
                this.ws = null;
            }

            this.scheduleReconnect();
        });
    }

    private scheduleReconnect(): void {
        if (this.stopped || this.reconnectTimer) {
            return;
        }

        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;

            this.connect();
        }, 5000);
    }

    private handleMessage(data: WebSocket.RawData): void {
        let message: unknown;

        try {
            message = JSON.parse(data.toString());
        } catch {
            console.warn("[ComfyUI WS] Received invalid JSON");

            return;
        }

        if (!this.isProgressStateMessage(message)) {
            return;
        }

        const { prompt_id, nodes } = message.data;

        const progress = this.calculateProgress(nodes);

        this.progressCache.set(prompt_id, {
            progress,
            updatedAt: Date.now(),
        });
    }

    private calculateProgress(nodes: Record<string, ComfyProgressNode>): number {
        const nodeList = Object.values(nodes);

        if (nodeList.length === 0) {
            return 0;
        }

        let completedUnits = 0;

        for (const node of nodeList) {
            if (node.state === "finished") {
                completedUnits += 1;
            }
        }

        return completedUnits / nodeList.length;
    }

    private async persistProgress(): Promise<void> {
        if (this.progressCache.size === 0) {
            return;
        }

        const entries = Array.from(this.progressCache.entries());

        for (const [promptId, cached] of entries) {
            try {
                await this.onProgress(promptId, cached.progress);

                this.progressCache.delete(promptId);
            } catch (error) {
                console.error(
                    `[ComfyUI WS] Failed to persist progress for ${promptId}:`,
                    error,
                );

                // Keep it in the cache.
                // It will be retried during the next interval.
            }
        }
    }

    private isProgressStateMessage(
        message: unknown,
    ): message is ComfyProgressStateMessage {
        if (typeof message !== "object" || message === null) {
            return false;
        }

        const value = message as Record<string, unknown>;

        if (value.type !== "progress_state") {
            return false;
        }

        const data = value.data;

        if (typeof data !== "object" || data === null) {
            return false;
        }

        const dataObject = data as Record<string, unknown>;

        return (
            typeof dataObject.prompt_id === "string" &&
            typeof dataObject.nodes === "object" &&
            dataObject.nodes !== null
        );
    }
}
