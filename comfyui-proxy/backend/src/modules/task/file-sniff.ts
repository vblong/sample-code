import { FileParamType } from "../workflow/workflow.types.js";

export interface DetectedFile {
    kind: FileParamType;
    // Always one of the extensions of FILE_KINDS[kind]; never taken from a client file name.
    ext: string;
    mime: string;
}

const startsWith = (buf: Uint8Array, bytes: number[], offset = 0) =>
    buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

const ascii = (buf: Uint8Array, start: number, end: number) =>
    Buffer.from(buf.subarray(start, end)).toString("latin1");

// Identifies a file by its first bytes. Only the formats that workflows accept are known;
// anything else, including a renamed file, is null. Looking at the content is the only
// trustworthy check, because the name and the mime type are chosen by the client.
export function detectFileType(buf: Uint8Array): DetectedFile | null {
    if (startsWith(buf, [0xff, 0xd8, 0xff])) {
        return { kind: "image", ext: "jpg", mime: "image/jpeg" };
    }
    if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        return { kind: "image", ext: "png", mime: "image/png" };
    }

    if (ascii(buf, 0, 4) === "RIFF" && buf.length >= 12) {
        const form = ascii(buf, 8, 12);
        if (form === "WEBP") return { kind: "image", ext: "webp", mime: "image/webp" };
        if (form === "WAVE") return { kind: "audio", ext: "wav", mime: "audio/wav" };
        return null;
    }

    // ISO base media: mp4, mov and m4a share a container and differ in the brand.
    if (buf.length >= 12 && ascii(buf, 4, 8) === "ftyp") {
        const brand = ascii(buf, 8, 12);
        if (brand === "qt  ") return { kind: "video", ext: "mov", mime: "video/quicktime" };
        if (brand === "M4A " || brand === "M4B ") {
            return { kind: "audio", ext: "m4a", mime: "audio/mp4" };
        }
        return { kind: "video", ext: "mp4", mime: "video/mp4" };
    }

    // Matroska and WebM share the EBML header; only WebM is accepted.
    if (startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3])) {
        return ascii(buf, 0, Math.min(buf.length, 64)).includes("webm")
            ? { kind: "video", ext: "webm", mime: "video/webm" }
            : null;
    }

    if (ascii(buf, 0, 4) === "fLaC") return { kind: "audio", ext: "flac", mime: "audio/flac" };
    if (ascii(buf, 0, 4) === "OggS") return { kind: "audio", ext: "ogg", mime: "audio/ogg" };

    if (ascii(buf, 0, 3) === "ID3") return { kind: "audio", ext: "mp3", mime: "audio/mpeg" };
    // An MPEG audio frame: 11 sync bits, then a valid version and layer (not AAC, not reserved).
    if (
        buf.length >= 2 &&
        buf[0] === 0xff &&
        ((buf[1] as number) & 0xe0) === 0xe0 &&
        (((buf[1] as number) >> 1) & 3) !== 0 &&
        (((buf[1] as number) >> 3) & 3) !== 1
    ) {
        return { kind: "audio", ext: "mp3", mime: "audio/mpeg" };
    }
    return null;
}
