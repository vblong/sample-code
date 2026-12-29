import { WorkflowError } from "../workflow/workflow.types.js";

// A before/after video is kept exactly as it was uploaded: the server has no ffmpeg to re-encode
// it, so it is checked instead. The checks catch what a person is likely to get wrong: a cut off
// file, a file of another kind with an mp4 name, audio only, and H.265 (HEVC), which many
// browsers cannot play. They are not a guarantee that every browser plays the file.
export const MAX_TASK_VIDEO_BYTES = 15 * 1024 * 1024;

export const VIDEO_PROBLEM_HINT = "Use an H.264 mp4 or a VP9 webm";

interface Box {
    type: string;
    // Where the content of the box starts and ends.
    body: number;
    end: number;
}

// The boxes found between `start` and `end`, or null when they do not fit together exactly.
function readBoxes(buf: Buffer, start: number, end: number): Box[] | null {
    const boxes: Box[] = [];
    let pos = start;
    while (pos < end) {
        if (pos + 8 > end) return null;
        let size = buf.readUInt32BE(pos);
        const type = buf.toString("latin1", pos + 4, pos + 8);
        let header = 8;
        if (size === 1) {
            if (pos + 16 > end) return null;
            const large = buf.readBigUInt64BE(pos + 8);
            if (large > BigInt(end - pos)) return null;
            size = Number(large);
            header = 16;
        } else if (size === 0) {
            // The box runs to the end of the file.
            size = end - pos;
        }
        if (size < header || pos + size > end) return null;
        boxes.push({ type, body: pos + header, end: pos + size });
        pos += size;
    }
    return boxes;
}

const HEVC_SAMPLE_ENTRIES = ["hvc1", "hev1", "hvcC", "dvh1", "dvhe"];

function checkMp4(buf: Buffer) {
    const invalid = () => new WorkflowError(`The file is not a valid mp4 video. ${VIDEO_PROBLEM_HINT}`);
    const top = readBoxes(buf, 0, buf.length);
    if (!top || top[0]?.type !== "ftyp") throw invalid();
    const moov = top.find((box) => box.type === "moov");
    if (!moov || !top.some((box) => box.type === "mdat")) throw invalid();

    const movie = readBoxes(buf, moov.body, moov.end);
    if (!movie || !movie.some((box) => box.type === "trak")) throw invalid();

    // The description of the movie is small, so searching it is cheap. The media data is not
    // searched: random bytes in it could look like anything.
    const description = buf.toString("latin1", moov.body, moov.end);
    if (!description.includes("vide")) {
        throw new WorkflowError(`The mp4 has no video track. ${VIDEO_PROBLEM_HINT}`);
    }
    if (HEVC_SAMPLE_ENTRIES.some((entry) => description.includes(entry))) {
        throw new WorkflowError(`H.265 (HEVC) video does not play in every browser. ${VIDEO_PROBLEM_HINT}`);
    }
}

// A WebM starts with an EBML header, followed at once by the Segment.
function checkWebm(buf: Buffer) {
    const segment = Buffer.from([0x18, 0x53, 0x80, 0x67]);
    if (buf.subarray(0, 512).indexOf(segment) === -1) {
        throw new WorkflowError(`The file is not a valid webm video. ${VIDEO_PROBLEM_HINT}`);
    }
}

// `ext` comes from the content (file-sniff.ts), never from the name the client sent.
export function checkTaskVideo(buffer: Buffer, ext: "mp4" | "webm"): { body: Buffer; mime: string; ext: string } {
    if (buffer.length === 0) throw new WorkflowError("The file is empty");
    if (buffer.length > MAX_TASK_VIDEO_BYTES) {
        throw new WorkflowError(`The video is too large (at most ${MAX_TASK_VIDEO_BYTES / (1024 * 1024)} MB)`);
    }
    if (ext === "mp4") checkMp4(buffer);
    else checkWebm(buffer);
    return { body: buffer, mime: ext === "mp4" ? "video/mp4" : "video/webm", ext };
}
