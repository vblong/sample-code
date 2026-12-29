export enum OrderStatus {
    OPEN = 'open',
    STAGE1 = 'stage1',
    STAGE2 = 'stage2',
    DECLINE = 'decline',
    OFFER = 'offer',
    COMPLETE = 'complete',
}

export enum OrderType {
    TXT2IMG = 'txt2img',
    IMG2IMG = 'img2img',
    EDIT = 'edit',
    EDIT_FREE = 'edit_free',
    EDIT_PREVIEW = 'edit_preview',
    FACESWAP_TEXT_BASIC = 'faceswap_text_basic',
    FACESWAP_TEXT_PREMIUM = 'faceswap_text_premium',
    FACESWAP_IMG = 'faceswap_img',
    EDIT_VIDEO_FREE = 'edit_video_free',
    EDIT_VIDEO_PREMIUM = 'edit_video_premium',
    IMG2VID = 'img2vid',
    /** An order made from a task: its files are listed by `order/:id/outputs`, not stored under a fixed name. */
    TASK = 'task',
}

export interface Order {
    id: string;
    userId: number;
    status: OrderStatus;
    type: OrderType;
    width: number;
    height: number;
    options: string;
    inputImage: string;
    maskImage: string;
    imageUrl: string;
    privacy: string;
    comfyJobId: string;
    tokenCostFree: number;
    tokenCostPremium: number;
    /** Only in the admin list of all orders: the task an order was made from, if any. */
    taskId?: number | null;
    taskName?: string | null;
    /** 1 when the task was deleted, so it has no editor to go to. */
    taskDeleted?: number | boolean | null;
}
