import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WorkflowError } from "../workflow/workflow.types.js";
import { MAX_TASK_VIDEO_BYTES, checkTaskVideo } from "./task-video.js";

// Minimal mp4 files built from boxes: enough structure for the checks, not playable.
const box = (type: string, ...parts: Buffer[]) => {
    const body = Buffer.concat(parts);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + body.length);
    head.write(type, 4, "latin1");
    return Buffer.concat([head, body]);
};
const ftyp = (brand = "isom") => box("ftyp", Buffer.from(brand), Buffer.alloc(4), Buffer.from("isomiso2"));
const track = (handler: string, entry: string) =>
    box(
        "trak",
        box(
            "mdia",
            box("hdlr", Buffer.alloc(8), Buffer.from(handler, "latin1"), Buffer.alloc(12)),
            box("minf", box("stbl", box("stsd", Buffer.alloc(8), box(entry, Buffer.alloc(16))))),
        ),
    );
const mp4 = (options: { handler?: string; entry?: string; mdat?: Buffer; moov?: boolean } = {}) =>
    Buffer.concat([
        ftyp(),
        options.moov === false
            ? Buffer.alloc(0)
            : box("moov", box("mvhd", Buffer.alloc(100)), track(options.handler ?? "vide", options.entry ?? "avc1")),
        box("mdat", options.mdat ?? Buffer.alloc(1000, 7)),
    ]);

const rejects = (fn: () => unknown, message: RegExp) =>
    assert.throws(fn, (err: unknown) => err instanceof WorkflowError && message.test(err.message));

describe("checkTaskVideo: mp4", () => {
    it("keeps an H.264 mp4 exactly as it is", () => {
        const file = mp4();
        const result = checkTaskVideo(file, "mp4");
        assert.equal(result.body, file);
        assert.equal(result.mime, "video/mp4");
        assert.equal(result.ext, "mp4");
    });

    it("accepts the movie description after the media data, and a box that runs to the end", () => {
        const moov = box("moov", box("mvhd", Buffer.alloc(100)), track("vide", "avc1"));
        checkTaskVideo(Buffer.concat([ftyp(), box("mdat", Buffer.alloc(50)), moov]), "mp4");
        const last = Buffer.concat([ftyp(), moov, Buffer.from([0, 0, 0, 0]), Buffer.from("mdat", "latin1"), Buffer.alloc(30)]);
        checkTaskVideo(last, "mp4");
    });

    it("accepts other codecs a browser can play, such as AV1 and VP9", () => {
        checkTaskVideo(mp4({ entry: "av01" }), "mp4");
        checkTaskVideo(mp4({ entry: "vp09" }), "mp4");
    });

    it("refuses a file that was cut off", () => {
        const file = mp4();
        rejects(() => checkTaskVideo(file.subarray(0, file.length - 10), "mp4"), /not a valid mp4/);
        rejects(() => checkTaskVideo(file.subarray(0, 30), "mp4"), /not a valid mp4/);
    });

    it("refuses a file without the movie description or the media data", () => {
        rejects(() => checkTaskVideo(mp4({ moov: false }), "mp4"), /not a valid mp4/);
        const noMedia = Buffer.concat([ftyp(), box("moov", box("mvhd", Buffer.alloc(100)), track("vide", "avc1"))]);
        rejects(() => checkTaskVideo(noMedia, "mp4"), /not a valid mp4/);
    });

    it("refuses a file that does not start with ftyp, and an image in the same container", () => {
        rejects(() => checkTaskVideo(Buffer.concat([box("free", Buffer.alloc(4)), mp4()]), "mp4"), /not a valid mp4/);
        const avif = Buffer.concat([ftyp("avif"), box("meta", Buffer.alloc(40)), box("mdat", Buffer.alloc(40))]);
        rejects(() => checkTaskVideo(avif, "mp4"), /not a valid mp4/);
    });

    it("refuses a box that claims to be bigger than the file", () => {
        const file = mp4();
        file.writeUInt32BE(file.length * 2, ftyp().length);
        rejects(() => checkTaskVideo(file, "mp4"), /not a valid mp4/);
    });

    it("refuses audio only", () => {
        rejects(() => checkTaskVideo(mp4({ handler: "soun", entry: "mp4a" }), "mp4"), /no video track/);
    });

    it("refuses H.265, which many browsers cannot play, and says what to use", () => {
        for (const entry of ["hvc1", "hev1"]) {
            rejects(() => checkTaskVideo(mp4({ entry }), "mp4"), /H\.265.*H\.264 mp4/);
        }
    });

    it("does not look into the media data: bytes that spell hvc1 there are only data", () => {
        checkTaskVideo(mp4({ mdat: Buffer.from("xxhvc1xxhev1videxx") }), "mp4");
    });

    it("refuses an empty file and one over the limit, before looking at the content", () => {
        rejects(() => checkTaskVideo(Buffer.alloc(0), "mp4"), /empty/);
        rejects(() => checkTaskVideo(Buffer.alloc(MAX_TASK_VIDEO_BYTES + 1), "mp4"), /too large \(at most 15 MB\)/);
    });
});

describe("checkTaskVideo: webm", () => {
    const ebml = [0x1a, 0x45, 0xdf, 0xa3];
    const webm = (segment = true) =>
        Buffer.concat([
            Buffer.from(ebml),
            Buffer.from([0x9f, 0x42, 0x82]),
            Buffer.from("webm"),
            segment ? Buffer.from([0x18, 0x53, 0x80, 0x67]) : Buffer.alloc(4),
            Buffer.alloc(200, 1),
        ]);

    it("keeps a webm as it is", () => {
        const file = webm();
        const result = checkTaskVideo(file, "webm");
        assert.equal(result.body, file);
        assert.equal(result.mime, "video/webm");
        assert.equal(result.ext, "webm");
    });

    it("refuses a webm without a segment", () => {
        rejects(() => checkTaskVideo(webm(false), "webm"), /not a valid webm/);
    });
});
