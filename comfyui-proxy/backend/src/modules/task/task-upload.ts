import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";
import multer from "multer";
import sharp from "sharp";
import { InputSlot } from "../workflow/workflow-engine.js";
import { FILE_KINDS, MAX_IMAGE_SIDE } from "../workflow/workflow.policy.js";
import { FileParamType, WorkflowError } from "../workflow/workflow.types.js";
import { detectFileType } from "./file-sniff.js";

export interface ReceivedFile {
    slot: string;
    kind: FileParamType;
    ext: string;
    mime: string;
    size: number;
    // File name in the uploads folder, also the key in S3: <orderId>_in_<slot>.<ext>
    storageKey: string;
    path: string;
}

const SNIFF_BYTES = 4100;
const MAX_OPTIONS_BYTES = 16 * 1024;

export function uploadsDir() {
    const dir = path.join(process.cwd(), "uploads");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

export function removeFiles(files: { path: string }[]) {
    for (const file of files) fs.rmSync(file.path, { force: true });
}

const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;
const withArticle = (word: string) => `${/^[aeiou]/.test(word) ? "an" : "a"} ${word}`;

function translateUploadError(err: unknown, slots: InputSlot[]) {
    if (err instanceof WorkflowError) return err;
    if (err instanceof multer.MulterError) {
        switch (err.code) {
            case "LIMIT_FILE_SIZE": {
                const slot = slots.find((s) => s.slot === err.field);
                const limit = slot ? FILE_KINDS[slot.kind].maxBytes : 0;
                return new WorkflowError(
                    `File "${err.field}" is too large${limit ? ` (at most ${megabytes(limit)})` : ""}`,
                );
            }
            case "LIMIT_UNEXPECTED_FILE":
                return new WorkflowError(`Unexpected file "${err.field}"`);
            default:
                return new WorkflowError("Invalid upload");
        }
    }
    // Malformed multipart bodies are the client's fault, anything else (disk) is ours.
    if (err instanceof Error && /multipart|boundary|unexpected end/i.test(err.message)) {
        return new WorkflowError("Invalid upload");
    }
    return err;
}

// Reads the multipart body: one file per input slot of the workflow plus the text field
// "options". Files are saved under a temporary name until their content has been checked.
export function receiveMultipart(
    req: Request,
    res: Response,
    slots: InputSlot[],
    orderId: string,
): Promise<{ options: unknown; files: { slot: string; path: string; size: number }[] }> {
    const allowed = new Set(slots.map((s) => s.slot));
    const upload = multer({
        storage: multer.diskStorage({
            destination: (_req, _file, cb) => cb(null, uploadsDir()),
            filename: (_req, file, cb) => cb(null, `${orderId}_tmp_${file.fieldname}`),
        }),
        limits: {
            // One more than the slots, so a file for an unknown field is named in the error
            // instead of tripping the count limit first.
            files: slots.length + 1,
            fileSize: Math.max(...slots.map((s) => FILE_KINDS[s.kind].maxBytes)),
            fields: 4,
            fieldSize: MAX_OPTIONS_BYTES,
            parts: slots.length + 5,
        },
        fileFilter: (_req, file, cb) =>
            allowed.has(file.fieldname)
                ? cb(null, true)
                : cb(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname)),
    }).fields(slots.map((s) => ({ name: s.slot, maxCount: 1 })));

    return new Promise((resolve, reject) => {
        upload(req, res, (err: unknown) => {
            const received = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
            const files = Object.values(received)
                .flat()
                .map((f) => ({ slot: f.fieldname, path: f.path, size: f.size }));
            if (err) {
                removeFiles(files);
                return reject(translateUploadError(err, slots));
            }
            resolve({ options: (req.body as Record<string, unknown> | undefined)?.["options"], files });
        });
    });
}

async function checkImage(buffer: Buffer, slot: string) {
    try {
        const image = sharp(buffer, { limitInputPixels: MAX_IMAGE_SIDE * MAX_IMAGE_SIDE });
        const { width, height } = await image.metadata();
        if (!width || !height) throw new Error("no size");
        if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
            throw new WorkflowError(
                `Image "${slot}" is too large (at most ${MAX_IMAGE_SIDE}x${MAX_IMAGE_SIDE} pixels)`,
            );
        }
        // A full decode of a thumbnail: a truncated or corrupt file fails here.
        await image.resize(8, 8, { fit: "inside" }).raw().toBuffer();
    } catch (err) {
        if (err instanceof WorkflowError) throw err;
        throw new WorkflowError(`File "${slot}" is not a valid image`);
    }
}

// Checks what was uploaded against the slots and gives each file its final name.
// Nothing is trusted from the client: type and extension come from the content.
// On any problem every file of the request is removed.
export async function validateUploadedFiles(
    received: { slot: string; path: string; size: number }[],
    slots: InputSlot[],
    orderId: string,
): Promise<ReceivedFile[]> {
    const done: ReceivedFile[] = [];
    const pending = [...received];
    try {
        for (const slot of slots) {
            const file = pending.find((f) => f.slot === slot.slot);
            if (!file) {
                if (slot.required) {
                    throw new WorkflowError(`Missing ${slot.kind} "${slot.slot}"`);
                }
                continue;
            }
            const buffer = fs.readFileSync(file.path);
            const size = buffer.length;
            const limit = FILE_KINDS[slot.kind].maxBytes;
            if (size === 0) throw new WorkflowError(`File "${slot.slot}" is empty`);
            if (size > limit) {
                throw new WorkflowError(`File "${slot.slot}" is too large (at most ${megabytes(limit)})`);
            }

            const detected = detectFileType(buffer.subarray(0, SNIFF_BYTES));
            if (!detected || detected.kind !== slot.kind) {
                throw new WorkflowError(`File "${slot.slot}" must be ${withArticle(slot.kind)}`);
            }
            if (slot.kind === "image") await checkImage(buffer, slot.slot);

            const storageKey = `${orderId}_in_${slot.slot}.${detected.ext}`;
            const finalPath = path.join(uploadsDir(), storageKey);
            fs.renameSync(file.path, finalPath);
            done.push({
                slot: slot.slot,
                kind: slot.kind,
                ext: detected.ext,
                mime: detected.mime,
                size,
                storageKey,
                path: finalPath,
            });
        }
        return done;
    } catch (err) {
        removeFiles(received);
        removeFiles(done);
        throw err;
    }
}

// The text field "options" holds the values the user chose, as a JSON object.
export function parseOrderOptions(raw: unknown): Record<string, unknown> {
    if (raw === undefined || raw === null || raw === "") return {};
    let value = raw;
    if (typeof raw === "string") {
        if (Buffer.byteLength(raw) > MAX_OPTIONS_BYTES) {
            throw new WorkflowError("options are too large");
        }
        try {
            value = JSON.parse(raw);
        } catch {
            throw new WorkflowError("options must be valid JSON");
        }
    }
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new WorkflowError("options must be a JSON object");
    }
    return value as Record<string, unknown>;
}
