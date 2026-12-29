import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import express from "express";
import sharp from "sharp";
import { WorkflowError } from "../workflow/workflow.types.js";
import { detectFileType } from "./file-sniff.js";
import { buildGif } from "./gif-fixture.js";
import {
    ImageStore,
    isTaskImageKey,
    isTaskImageKind,
    MAX_TASK_ANIMATION_FRAMES,
    MAX_TASK_ANIMATION_PIXELS,
    MAX_TASK_ANIMATION_SIDE,
    MAX_TASK_IMAGE_BYTES,
    MAX_TASK_IMAGE_SIDE,
    processTaskImage,
    processTaskMedia,
    receiveTaskImage,
    resolveTaskImage,
    taskImageKey,
    taskMediaKind,
    taskOptionImageKey,
} from "./task-images.js";
import { MAX_TASK_VIDEO_BYTES } from "./task-video.js";

const UUID = "0b6f1c1e-5d2a-4d5e-9d1f-3a7c2b9e8f10";
const KEY = `task-images/7/after-${UUID}.webp`;

const png = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "#ff8800" } }).png().toBuffer();

const rejects = (promise: Promise<unknown>, message: RegExp) =>
    assert.rejects(promise, (err: unknown) => err instanceof WorkflowError && message.test(err.message));

describe("task image keys", () => {
    it("builds keys that pass the key check", () => {
        const key = taskImageKey(12, "before", UUID);
        assert.equal(key, `task-images/12/before-${UUID}.webp`);
        assert.equal(isTaskImageKey(key), true);
    });

    it("only accepts keys of exactly that shape", () => {
        for (const bad of [
            "",
            null,
            undefined,
            5,
            "orders/abc_in_photo.png",
            "task-images/7/after-x.webp",
            `task-images/7/thumbnail-${UUID}.webp`,
            `task-images/../orders/${UUID}.webp`,
            `task-images/7/after-${UUID}.webp/../../secret`,
            ` task-images/7/after-${UUID}.webp`,
            `https://evil.example/task-images/7/after-${UUID}.webp`,
        ]) {
            assert.equal(isTaskImageKey(bad), false, String(bad));
        }
    });

    it("accepts the video extensions for before, after and option pictures", () => {
        for (const ext of ["mp4", "webm"]) {
            assert.equal(isTaskImageKey(taskImageKey(3, "after", UUID, ext)), true, ext);
            assert.equal(isTaskImageKey(taskOptionImageKey(3, UUID, ext)), true, ext);
        }
        assert.equal(isTaskImageKey(taskOptionImageKey(3, UUID)), true);
        for (const bad of ["mov", "gif", "mp4.webp", "MP4", "avi"]) {
            assert.equal(isTaskImageKey(`task-images/3/before-${UUID}.${bad}`), false, bad);
            assert.equal(isTaskImageKey(`task-images/3/option-${UUID}.${bad}`), false, bad);
        }
    });

    it("tells a video from an image by the end of the key or of an old link", () => {
        assert.equal(taskMediaKind(taskImageKey(3, "after", UUID, "mp4")), "video");
        assert.equal(taskMediaKind(taskImageKey(3, "after", UUID, "webm")), "video");
        assert.equal(taskMediaKind(taskImageKey(3, "after", UUID)), "image");
        assert.equal(taskMediaKind("https://cdn.example/a.MP4?x=1"), "video");
        assert.equal(taskMediaKind("https://cdn.example/a.jpg"), "image");
        assert.equal(taskMediaKind(null), null);
        assert.equal(taskMediaKind(""), null);
    });

    it("knows the two kinds", () => {
        assert.equal(isTaskImageKind("before"), true);
        assert.equal(isTaskImageKind("after"), true);
        assert.equal(isTaskImageKind("thumbnail"), false);
        assert.equal(isTaskImageKind(undefined), false);
    });
});

describe("resolveTaskImage", () => {
    const store: ImageStore = {
        put: async () => undefined,
        remove: async () => undefined,
        signedUrl: async (key) => `https://signed.example/${key}?sig=1`,
    };

    it("signs an uploaded image", async () => {
        assert.equal(await resolveTaskImage(KEY, store), `https://signed.example/${KEY}?sig=1`);
    });

    it("passes an old link or path through unchanged", async () => {
        assert.equal(await resolveTaskImage("https://cdn.example/a.jpg", store), "https://cdn.example/a.jpg");
        assert.equal(await resolveTaskImage("/assets/a.jpg", store), "/assets/a.jpg");
    });

    it("never signs or returns anything else", async () => {
        for (const bad of [null, undefined, "", "orders/other-users-photo.png", "javascript:alert(1)", "https://a b"]) {
            assert.equal(await resolveTaskImage(bad, store), null, String(bad));
        }
        assert.equal(await resolveTaskImage("https://x/" + "a".repeat(520), store), null);
    });
});

describe("processTaskImage", () => {
    it("re-encodes an image as webp", async () => {
        const { body, mime } = await processTaskImage(await png(300, 200));
        assert.equal(mime, "image/webp");
        const meta = await sharp(body).metadata();
        assert.equal(meta.format, "webp");
        assert.deepEqual([meta.width, meta.height], [300, 200]);
    });

    it("shrinks a large image to the longest side and keeps the aspect ratio", async () => {
        const { body } = await processTaskImage(await png(3200, 1600));
        const meta = await sharp(body).metadata();
        assert.deepEqual([meta.width, meta.height], [MAX_TASK_IMAGE_SIDE, MAX_TASK_IMAGE_SIDE / 2]);
    });

    it("accepts jpeg and webp too", async () => {
        const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#00f" } }).jpeg().toBuffer();
        const webp = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#00f" } }).webp().toBuffer();
        assert.equal((await processTaskImage(jpeg)).mime, "image/webp");
        assert.equal((await processTaskImage(webp)).mime, "image/webp");
    });

    it("drops metadata such as the position of the photo", async () => {
        const withExif = await sharp(await png(40, 40))
            .jpeg()
            .withExif({ IFD0: { Copyright: "secret" } })
            .toBuffer();
        assert.ok((await sharp(withExif).metadata()).exif, "the test image has exif");
        const { body } = await processTaskImage(withExif);
        assert.equal((await sharp(body).metadata()).exif, undefined);
    });

    it("rejects what is not an image, whatever it is called", async () => {
        await rejects(processTaskImage(Buffer.from("<svg onload=alert(1)></svg>")), /jpg, png, gif or webp/);
        await rejects(processTaskImage(Buffer.from("%PDF-1.7 ...")), /jpg, png, gif or webp/);
        await rejects(processTaskImage(Buffer.alloc(0)), /empty/);
    });

    it("rejects a broken image and an oversized file", async () => {
        const truncated = (await png(200, 200)).subarray(0, 40);
        await rejects(processTaskImage(truncated), /not a valid image/);
        const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(MAX_TASK_IMAGE_BYTES)]);
        await rejects(processTaskImage(big), /too large/);
    });
});

describe("processTaskImage with animations", () => {
    const meta = (body: Buffer) => sharp(body, { animated: true }).metadata();

    it("keeps an animated gif animated, as webp, with its timing", async () => {
        const gif = buildGif({ width: 60, height: 40, frames: [0, 80, 160, 240], delay: 7, loop: 0 });
        const { body, mime } = await processTaskImage(gif);
        assert.equal(mime, "image/webp");
        const m = await meta(body);
        assert.equal(m.format, "webp");
        assert.equal(m.pages, 4);
        assert.deepEqual([m.width, m.pageHeight], [60, 40]);
        assert.equal(m.loop, 0);
        assert.deepEqual(m.delay, [70, 70, 70, 70]);
    });

    it("keeps the frames as they were, in order", async () => {
        const gif = buildGif({ width: 16, height: 16, frames: [20, 220] });
        const { body } = await processTaskImage(gif);
        const frames = [];
        for (const page of [0, 1]) {
            const { data } = await sharp(body, { page }).greyscale().raw().toBuffer({ resolveWithObject: true });
            frames.push(data[0] as number);
        }
        assert.ok(Math.abs((frames[0] as number) - 20) < 12, `first frame ${frames[0]}`);
        assert.ok(Math.abs((frames[1] as number) - 220) < 12, `second frame ${frames[1]}`);
    });

    it("shrinks an animation to the animation size, with every frame and the aspect ratio", async () => {
        const gif = buildGif({ width: 1200, height: 300, frames: [10, 120, 230] });
        const { body } = await processTaskImage(gif);
        const m = await meta(body);
        assert.equal(m.pages, 3);
        assert.deepEqual([m.width, m.pageHeight], [MAX_TASK_ANIMATION_SIDE, MAX_TASK_ANIMATION_SIDE / 4]);
    });

    it("never enlarges an animation", async () => {
        const { body } = await processTaskImage(buildGif({ width: 20, height: 10, frames: [0, 255] }));
        const m = await meta(body);
        assert.deepEqual([m.width, m.pageHeight], [20, 10]);
    });

    it("keeps an animated webp animated too", async () => {
        const gif = buildGif({ width: 30, height: 30, frames: [0, 100, 200], delay: 12 });
        const webp = await sharp(gif, { animated: true }).webp().toBuffer();
        assert.equal((await meta(webp)).pages, 3);
        const { body } = await processTaskImage(webp);
        const m = await meta(body);
        assert.equal(m.pages, 3);
        assert.deepEqual(m.delay, [120, 120, 120]);
    });

    it("turns a gif with one frame into a still webp", async () => {
        const { body, mime } = await processTaskImage(buildGif({ width: 50, height: 50, frames: [128] }));
        assert.equal(mime, "image/webp");
        const m = await meta(body);
        assert.equal(m.format, "webp");
        assert.equal(m.pages ?? 1, 1);
    });

    it("limits the frames", async () => {
        // consecutive frames differ: the webp encoder merges identical ones into a single frame
        const grays = (n: number) => Array.from({ length: n }, (_, i) => (i * 37) % 256);
        const many = buildGif({ width: 1, height: 1, frames: grays(MAX_TASK_ANIMATION_FRAMES + 1) });
        await rejects(processTaskImage(many), /too many frames \(at most 200\)/);
        const enough = buildGif({ width: 1, height: 1, frames: grays(MAX_TASK_ANIMATION_FRAMES) });
        assert.equal((await meta((await processTaskImage(enough)).body)).pages, MAX_TASK_ANIMATION_FRAMES);
    });

    it("limits all the frames together, before anything is decoded", async () => {
        const size = Math.ceil(Math.sqrt(MAX_TASK_ANIMATION_PIXELS / 4)) + 1;
        const huge = buildGif({ width: size, height: size, frames: [0, 1, 2, 3] });
        assert.ok(huge.length < MAX_TASK_IMAGE_BYTES, `the test file is ${huge.length} bytes`);
        await rejects(processTaskImage(huge), /animation is too large/);
    });

    it("rejects a broken gif", async () => {
        const gif = buildGif({ width: 40, height: 40, frames: [0, 100, 200] });
        await rejects(processTaskImage(gif.subarray(0, 300)), /not a valid image/);
        await rejects(processTaskImage(Buffer.from("GIF89a....")), /not a valid image/);
    });

    it("does not let a gif into the files of an order", () => {
        // the check of the order files is separate and still refuses it
        assert.equal(detectFileType(buildGif({ width: 4, height: 4, frames: [0, 9] })), null);
    });
});

describe("receiveTaskImage", () => {
    let server: Server;
    let base = "";

    before(async () => {
        const app = express();
        app.put("/upload", async (req, res) => {
            try {
                const buffer = await receiveTaskImage(req, res);
                res.json({ bytes: buffer.length });
            } catch (err: any) {
                res.status(err instanceof WorkflowError ? err.status : 500).json({ message: err.message });
            }
        });
        server = app.listen(0);
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    after(() => server.close());

    const send = (form: FormData) => fetch(`${base}/upload`, { method: "PUT", body: form });
    const file = (bytes: number, name = "photo.png") => new File([new Uint8Array(bytes)], name);

    it("returns the content of the file in the field image", async () => {
        const form = new FormData();
        form.append("image", file(1234));
        const res = await send(form);
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { bytes: 1234 });
    });

    it("rejects a missing file, another field name and a second file", async () => {
        assert.equal((await send(new FormData())).status, 400);

        const wrongField = new FormData();
        wrongField.append("photo", file(10));
        assert.equal((await send(wrongField)).status, 400);

        const two = new FormData();
        two.append("image", file(10));
        two.append("image", file(10, "other.png"));
        assert.equal((await send(two)).status, 400);
    });

    it("rejects text fields and files over the size limit", async () => {
        const withField = new FormData();
        withField.append("image", file(10));
        withField.append("note", "x");
        assert.equal((await send(withField)).status, 400);

        const big = new FormData();
        big.append("image", file(MAX_TASK_IMAGE_BYTES + 1));
        const res = await send(big);
        assert.equal(res.status, 400);
        assert.match(((await res.json()) as { message: string }).message, /too large/);
    });

    it("takes a larger file when the caller allows more, and still stops at that limit", async () => {
        const app = express();
        app.put("/video", async (req, res) => {
            try {
                const buffer = await receiveTaskImage(req, res, MAX_TASK_VIDEO_BYTES);
                res.json({ bytes: buffer.length });
            } catch (err: any) {
                res.status(err instanceof WorkflowError ? err.status : 500).json({ message: err.message });
            }
        });
        const videoServer = app.listen(0);
        try {
            const url = `http://127.0.0.1:${(videoServer.address() as AddressInfo).port}/video`;
            const ok = new FormData();
            ok.append("image", file(MAX_TASK_IMAGE_BYTES + 1));
            assert.equal((await fetch(url, { method: "PUT", body: ok })).status, 200);

            const big = new FormData();
            big.append("image", file(MAX_TASK_VIDEO_BYTES + 1));
            const res = await fetch(url, { method: "PUT", body: big });
            assert.equal(res.status, 400);
            assert.match(((await res.json()) as { message: string }).message, /at most 15 MB/);
        } finally {
            videoServer.close();
        }
    });
});

describe("processTaskMedia", () => {
    const box = (type: string, ...parts: Buffer[]) => {
        const body = Buffer.concat(parts);
        const head = Buffer.alloc(8);
        head.writeUInt32BE(8 + body.length);
        head.write(type, 4, "latin1");
        return Buffer.concat([head, body]);
    };
    const mp4 = (brand = "isom") =>
        Buffer.concat([
            box("ftyp", Buffer.from(brand), Buffer.alloc(4), Buffer.from("isomiso2")),
            box(
                "moov",
                box("mvhd", Buffer.alloc(100)),
                box(
                    "trak",
                    box("mdia", box("hdlr", Buffer.alloc(8), Buffer.from("vide"), Buffer.alloc(12)), box("minf", Buffer.from("avc1"))),
                ),
            ),
            box("mdat", Buffer.alloc(100, 3)),
        ]);

    it("keeps an mp4 as it is, with its extension from the content", async () => {
        const file = mp4();
        const result = await processTaskMedia(file);
        assert.equal(result.body, file);
        assert.deepEqual([result.mime, result.ext], ["video/mp4", "mp4"]);
    });

    it("still turns an image into a webp, and a gif into an animated webp", async () => {
        const still = await processTaskMedia(await png(40, 30));
        assert.deepEqual([still.mime, still.ext], ["image/webp", "webp"]);
        assert.equal(detectFileType(still.body)?.ext, "webp");

        const gif = await processTaskMedia(buildGif({ width: 8, height: 8, frames: [0, 128, 255] }));
        assert.deepEqual([gif.mime, gif.ext], ["image/webp", "webp"]);
    });

    it("refuses a quicktime movie, a renamed document and an empty file, naming what is allowed", async () => {
        await rejects(processTaskMedia(mp4("qt  ")), /jpg, png, gif or webp image, or an mp4 or webm video/);
        await rejects(processTaskMedia(Buffer.from("%PDF-1.7 not a video")), /mp4 or webm video/);
        await rejects(processTaskMedia(Buffer.alloc(0)), /mp4 or webm video/);
    });

    it("refuses a broken mp4 with the reason", async () => {
        const file = mp4();
        await rejects(processTaskMedia(file.subarray(0, file.length - 20)), /not a valid mp4/);
    });
});
