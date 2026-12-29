import { OutputDef, OutputKind } from "./workflow.types.js";

export const MAX_OUTPUT_FILES = 20;

export interface OutputFile {
    name: string;
    kind: OutputKind;
    role: string;
    index: number;
    filename: string;
    subfolder: string;
    type: string;
    ext: string;
    mime: string;
    storageKey: string;
}

const MIME: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    flac: "audio/flac",
};

function isRecord(value: unknown): value is Record<string, any> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ComfyUI lists files under a key per media type (images, gifs, videos...), so every
// array of file descriptors on the node is considered. Temp/preview files are skipped.
function filesOfNode(node: unknown) {
    const found: { filename: string; subfolder: string; type: string }[] = [];
    if (!isRecord(node)) return found;
    for (const value of Object.values(node)) {
        if (!Array.isArray(value)) continue;
        for (const item of value) {
            if (
                isRecord(item) &&
                typeof item.filename === "string" &&
                item.type === "output"
            ) {
                found.push({
                    filename: item.filename,
                    subfolder: typeof item.subfolder === "string" ? item.subfolder : "",
                    type: item.type,
                });
            }
        }
    }
    return found;
}

// The first final image/video keeps the legacy file name that the existing
// /order/:id/output endpoint and frontend rely on.
function storageKey(
    orderId: string,
    def: OutputDef,
    index: number,
    ext: string,
    legacyTaken: Set<string>,
) {
    if (def.role === "final" && index === 0 && !legacyTaken.has(def.kind)) {
        if (def.kind === "image") {
            legacyTaken.add(def.kind);
            return `${orderId}_output_image.jpg`;
        }
        if (def.kind === "video") {
            legacyTaken.add(def.kind);
            return `${orderId}_output_video.mp4`;
        }
    }
    return `${orderId}_${def.name}_${index}.${ext}`;
}

export function collectOutputs(
    orderId: string,
    defs: OutputDef[],
    historyOutputs: unknown,
): { files: OutputFile[]; missing: string[] } {
    const files: OutputFile[] = [];
    const missing: string[] = [];
    const legacyTaken = new Set<string>();
    const outputs = isRecord(historyOutputs) ? historyOutputs : {};

    for (const def of defs) {
        const found = Object.hasOwn(outputs, def.node)
            ? filesOfNode(outputs[def.node])
            : [];
        if (found.length === 0) {
            if (!def.optional) missing.push(def.name);
            continue;
        }
        const chosen = def.multiple ? found : found.slice(0, 1);
        chosen.forEach((file, index) => {
            if (files.length >= MAX_OUTPUT_FILES) return;
            const ext =
                (file.filename.split(".").pop() ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") ||
                "bin";
            files.push({
                name: def.name,
                kind: def.kind,
                role: def.role ?? "extra",
                index,
                ...file,
                ext,
                mime: MIME[ext] ?? "application/octet-stream",
                storageKey: storageKey(orderId, def, index, ext, legacyTaken),
            });
        });
    }
    return { files, missing };
}
