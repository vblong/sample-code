import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Request, Response } from "express";
import multer from "multer";
import sharp from "sharp";
import { CONSTS } from "../../../consts.js";
import { s3V3Client } from "../../../helper/s3.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { detectFileType } from "./file-sniff.js";
import { checkTaskVideo } from "./task-video.js";

export const TASK_IMAGE_KINDS = ["before", "after"] as const;
export type TaskImageKind = (typeof TASK_IMAGE_KINDS)[number];

export const isTaskImageKind = (value: unknown): value is TaskImageKind =>
    (TASK_IMAGE_KINDS as readonly unknown[]).includes(value);

// What an admin may upload, and what is kept: the longest side is limited, so a phone photo
// does not end up on every task card.
export const MAX_TASK_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TASK_IMAGE_SIDE = 1600;
const MAX_INPUT_PIXELS = 36_000_000;
// An animation (gif or animated webp) is kept as an animated webp, but smaller: a card shows it
// at a fraction of this size. The frame count and the size of all frames together, as decoded,
// are limited because a small file can hold a huge number of pixels.
export const MAX_TASK_ANIMATION_SIDE = 800;
export const MAX_TASK_ANIMATION_FRAMES = 200;
export const MAX_TASK_ANIMATION_PIXELS = 50_000_000;
const SNIFF_BYTES = 4100;
const SIGNED_URL_SECONDS = 6 * 3600;

// Keys are always built by the server. A stored value is only signed when it has exactly
// this shape, so a task can never be made to hand out another object of the bucket.
// A before, after or option value file is an image (webp) or a video (mp4, webm).
const KEY_RE = /^task-images\/\d+\/(before|after|option)-[0-9a-f-]{36}\.(webp|mp4|webm)$/;
// Images that were entered as a link before uploads existed.
const LEGACY_URL_RE = /^(https?:\/\/|\/)\S+$/;

export const isTaskImageKey = (value: unknown): value is string =>
    typeof value === "string" && KEY_RE.test(value);

export type TaskMediaKind = "image" | "video";

// Whether a stored value is a video, told from the end of the key (an old link: from the end of
// its path). Null when there is no value.
export const taskMediaKind = (value: string | null | undefined): TaskMediaKind | null => {
    if (!value) return null;
    return /\.(mp4|webm)(\?.*)?$/i.test(value) ? "video" : "image";
};

export const taskImageKey = (taskId: number, kind: TaskImageKind, token: string, ext = "webp") =>
    `task-images/${taskId}/${kind}-${token}.${ext}`;

// The picture of one value of one option; which value it is for is kept in the table
// task_option_images, not in the key.
export const taskOptionImageKey = (taskId: number, token: string, ext = "webp") =>
    `task-images/${taskId}/option-${token}.${ext}`;

export interface ImageStore {
    put(key: string, body: Buffer, contentType: string): Promise<void>;
    remove(key: string): Promise<void>;
    signedUrl(key: string): Promise<string>;
}

export const s3ImageStore: ImageStore = {
    async put(key, body, contentType) {
        await s3V3Client.send(
            new PutObjectCommand({
                Bucket: CONSTS.AMAZON_S3.BUCKET_NAME,
                Key: key,
                Body: body,
                ContentType: contentType,
            }),
        );
    },
    async remove(key) {
        await s3V3Client.send(
            new DeleteObjectCommand({ Bucket: CONSTS.AMAZON_S3.BUCKET_NAME, Key: key }),
        );
    },
    signedUrl(key) {
        return getSignedUrl(
            s3V3Client,
            new GetObjectCommand({ Bucket: CONSTS.AMAZON_S3.BUCKET_NAME, Key: key }),
            { expiresIn: SIGNED_URL_SECONDS },
        );
    },
};

// The link a client gets for a stored image value: a fresh signed link for an uploaded image,
// an old link or path as it is, and nothing for anything else.
export async function resolveTaskImage(
    value: string | null | undefined,
    store: ImageStore,
): Promise<string | null> {
    if (!value) return null;
    if (KEY_RE.test(value)) return store.signedUrl(value);
    return LEGACY_URL_RE.test(value) && value.length <= 512 ? value : null;
}

// A gif is accepted here and only here: the sniffer used for the files of an order does not know
// it, so a user cannot put one into an image slot of a workflow.
const isGif = (buffer: Buffer) => {
    const head = buffer.subarray(0, 6).toString("latin1");
    return head === "GIF87a" || head === "GIF89a";
};

// Checks the content (never the name or the type sent by the client) and re-encodes the
// image as webp. A still is rotated upright and limited to MAX_TASK_IMAGE_SIDE on the longest
// side; an animation (gif, animated webp) stays animated, with its timing, limited to
// MAX_TASK_ANIMATION_SIDE and to the frame and pixel limits above. Metadata such as GPS position
// does not survive the re-encoding.
export async function processTaskImage(buffer: Buffer): Promise<{ body: Buffer; mime: string }> {
    if (buffer.length === 0) throw new WorkflowError("The file is empty");
    if (buffer.length > MAX_TASK_IMAGE_BYTES) {
        throw new WorkflowError(`The image is too large (at most ${MAX_TASK_IMAGE_BYTES / (1024 * 1024)} MB)`);
    }
    const detected = detectFileType(buffer.subarray(0, SNIFF_BYTES));
    if (detected?.kind !== "image" && !isGif(buffer)) {
        throw new WorkflowError("The file must be a jpg, png, gif or webp image");
    }

    let frames = 1;
    let pixels = 0;
    try {
        // Only the header is read here, so nothing is decoded before the limits are checked.
        const meta = await sharp(buffer, { animated: true, limitInputPixels: false }).metadata();
        frames = meta.pages ?? 1;
        pixels = (meta.width ?? 0) * (meta.pageHeight ?? meta.height ?? 0) * frames;
    } catch {
        throw new WorkflowError("The file is not a valid image");
    }

    if (frames > 1) {
        if (frames > MAX_TASK_ANIMATION_FRAMES) {
            throw new WorkflowError(`The animation has too many frames (at most ${MAX_TASK_ANIMATION_FRAMES})`);
        }
        if (pixels > MAX_TASK_ANIMATION_PIXELS) {
            throw new WorkflowError("The animation is too large: use fewer frames or a smaller size");
        }
        try {
            const body = await sharp(buffer, { animated: true, limitInputPixels: MAX_TASK_ANIMATION_PIXELS })
                .resize({
                    width: MAX_TASK_ANIMATION_SIDE,
                    height: MAX_TASK_ANIMATION_SIDE,
                    fit: "inside",
                    withoutEnlargement: true,
                })
                .webp({ quality: 80 })
                .toBuffer();
            return { body, mime: "image/webp" };
        } catch {
            throw new WorkflowError("The file is not a valid image");
        }
    }

    try {
        const body = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
            .rotate()
            .resize({
                width: MAX_TASK_IMAGE_SIDE,
                height: MAX_TASK_IMAGE_SIDE,
                fit: "inside",
                withoutEnlargement: true,
            })
            .webp({ quality: 85 })
            .toBuffer();
        return { body, mime: "image/webp" };
    } catch {
        throw new WorkflowError("The file is not a valid image");
    }
}

// What an admin may upload as a before or after picture: an image (see processTaskImage), or an
// mp4 or webm video, which is kept as it is after it has been checked (see task-video.ts).
// A video is far smaller than the same animation as a gif or an animated webp.
export async function processTaskMedia(
    buffer: Buffer,
): Promise<{ body: Buffer; mime: string; ext: string }> {
    const detected = detectFileType(buffer.subarray(0, SNIFF_BYTES));
    if (detected?.kind === "video" && (detected.ext === "mp4" || detected.ext === "webm")) {
        return checkTaskVideo(buffer, detected.ext);
    }
    if (detected?.kind !== "image" && !isGif(buffer)) {
        throw new WorkflowError("The file must be a jpg, png, gif or webp image, or an mp4 or webm video");
    }
    return { ...(await processTaskImage(buffer)), ext: "webp" };
}

// Reads a multipart body with exactly one file in the field "image". The file stays in memory,
// the size limit keeps that small.
export function receiveTaskImage(
    req: Request,
    res: Response,
    maxBytes = MAX_TASK_IMAGE_BYTES,
): Promise<Buffer> {
    const upload = multer({
        storage: multer.memoryStorage(),
        limits: { files: 1, fields: 0, fileSize: maxBytes, parts: 2 },
    }).single("image");

    return new Promise((resolve, reject) => {
        upload(req, res, (err: unknown) => {
            if (err instanceof multer.MulterError) {
                return reject(
                    new WorkflowError(
                        err.code === "LIMIT_FILE_SIZE"
                            ? `The file is too large (at most ${maxBytes / (1024 * 1024)} MB)`
                            : "Send one image in the field \"image\"",
                    ),
                );
            }
            if (err) {
                const malformed = err instanceof Error && /multipart|boundary|unexpected end/i.test(err.message);
                return reject(malformed ? new WorkflowError("Invalid upload") : err);
            }
            if (!req.file) return reject(new WorkflowError("Send one image in the field \"image\""));
            resolve(req.file.buffer);
        });
    });
}
