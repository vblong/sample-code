import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { InputSlot } from "../workflow/workflow-engine.js";
import { WorkflowError } from "../workflow/workflow.types.js";
import { parseOrderOptions, validateUploadedFiles } from "./task-upload.js";

const ORDER = "11111111-2222-3333-4444-555555555555";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "task-upload-"));
const originalCwd = process.cwd();
const uploads = () => path.join(root, "uploads");

before(() => {
    process.chdir(root);
    fs.mkdirSync(uploads());
});
after(() => {
    process.chdir(originalCwd);
    fs.rmSync(root, { recursive: true, force: true });
});

const slot = (name: string, kind: InputSlot["kind"], required = true): InputSlot => ({
    slot: name,
    param: name,
    kind,
    label: name,
    required,
});

let counter = 0;
// What multer leaves behind before the checks: a temporary file named by slot.
function received(slotName: string, content: Buffer | string) {
    const file = path.join(uploads(), `${ORDER}_tmp_${slotName}_${counter++}`);
    fs.writeFileSync(file, content);
    return { slot: slotName, path: file, size: fs.statSync(file).size };
}
const png = (width = 64, height = 64) =>
    sharp({ create: { width, height, channels: 3, background: "#ff8800" } }).png().toBuffer();
const jpg = () =>
    sharp({ create: { width: 32, height: 32, channels: 3, background: "#0088ff" } }).jpeg().toBuffer();
const mp4 = () => Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypisom"), Buffer.alloc(40)]);
const filesIn = () => fs.readdirSync(uploads()).sort();
const message = async (promise: Promise<unknown>) => {
    try {
        await promise;
        return "";
    } catch (err) {
        assert.ok(err instanceof WorkflowError, String(err));
        return err.message;
    }
};

describe("validateUploadedFiles", () => {
    it("names each file by slot and detected type, ignoring everything the client said", async () => {
        const files = await validateUploadedFiles(
            [received("person", await png()), received("background", await jpg())],
            [slot("person", "image"), slot("background", "image")],
            ORDER,
        );
        assert.deepEqual(
            files.map((f) => [f.slot, f.storageKey, f.mime, f.ext, f.kind]),
            [
                ["person", `${ORDER}_in_person.png`, "image/png", "png", "image"],
                ["background", `${ORDER}_in_background.jpg`, "image/jpeg", "jpg", "image"],
            ],
        );
        assert.deepEqual(filesIn(), [`${ORDER}_in_background.jpg`, `${ORDER}_in_person.png`]);
        assert.ok(files.every((f) => fs.existsSync(f.path) && f.size > 0));
        for (const f of files) fs.rmSync(f.path);
    });

    it("accepts a video by its container without decoding it", async () => {
        const [file] = await validateUploadedFiles(
            [received("clip", mp4())],
            [slot("clip", "video")],
            ORDER,
        );
        assert.equal(file!.storageKey, `${ORDER}_in_clip.mp4`);
        assert.equal(file!.mime, "video/mp4");
        fs.rmSync(file!.path);
    });

    it("rejects a file of another kind than its slot", async () => {
        assert.match(
            await message(validateUploadedFiles([received("clip", await png())], [slot("clip", "video")], ORDER)),
            /File "clip" must be a video/,
        );
        assert.match(
            await message(validateUploadedFiles([received("person", mp4())], [slot("person", "image")], ORDER)),
            /File "person" must be an image/,
        );
        assert.match(
            await message(validateUploadedFiles([received("voice", await png())], [slot("voice", "audio")], ORDER)),
            /File "voice" must be an audio/,
        );
    });

    it("rejects scripts and documents, however they are named", async () => {
        for (const content of ["<?php echo 1; ?>", "#!/bin/sh\n", "<svg onload=alert(1)>", "not an image at all"]) {
            assert.match(
                await message(validateUploadedFiles([received("person", content)], [slot("person", "image")], ORDER)),
                /must be an image/,
                content,
            );
        }
    });

    it("rejects an empty file, a truncated image and an oversized image", async () => {
        const slots = [slot("person", "image")];
        assert.match(await message(validateUploadedFiles([received("person", "")], slots, ORDER)), /is empty/);

        const whole = await png(300, 300);
        assert.match(
            await message(validateUploadedFiles([received("person", whole.subarray(0, 120))], slots, ORDER)),
            /not a valid image/,
        );

        assert.match(
            await message(validateUploadedFiles([received("person", await png(2049, 8))], slots, ORDER)),
            /too large \(at most 2048x2048 pixels\)/,
        );
        assert.equal((await validateUploadedFiles([received("person", await png(2048, 8))], slots, ORDER)).length, 1);
        fs.rmSync(path.join(uploads(), `${ORDER}_in_person.png`));
    });

    it("rejects a file above the size limit of its kind", async () => {
        const big = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypisom"), Buffer.alloc(10 * 1024 * 1024)]);
        assert.match(
            await message(validateUploadedFiles([received("clip", big)], [slot("clip", "video")], ORDER)),
            /File "clip" is too large \(at most 10 MB\)/,
        );
    });

    it("requires the required slots and skips optional ones", async () => {
        assert.match(
            await message(validateUploadedFiles([received("person", await png())], [slot("person", "image"), slot("background", "image")], ORDER)),
            /Missing image "background"/,
        );
        const files = await validateUploadedFiles(
            [received("person", await png())],
            [slot("person", "image"), slot("background", "image", false)],
            ORDER,
        );
        assert.deepEqual(files.map((f) => f.slot), ["person"]);
        fs.rmSync(files[0]!.path);
    });

    it("leaves nothing behind when any file of the request is rejected", async () => {
        const result = message(
            validateUploadedFiles(
                [received("person", await png()), received("background", "<?php ?>")],
                [slot("person", "image"), slot("background", "image")],
                ORDER,
            ),
        );
        assert.match(await result, /File "background" must be an image/);
        assert.deepEqual(filesIn(), []);
    });

    it("ignores uploads that belong to no slot", async () => {
        const stray = received("sneaky", await png());
        const files = await validateUploadedFiles([stray], [slot("person", "image", false)], ORDER);
        assert.deepEqual(files, []);
    });
});

describe("parseOrderOptions", () => {
    it("reads a JSON object, also from an already parsed body", () => {
        assert.deepEqual(parseOrderOptions('{"lighting":true}'), { lighting: true });
        assert.deepEqual(parseOrderOptions({ a: 1 }), { a: 1 });
    });

    it("treats a missing value as no options", () => {
        for (const none of [undefined, null, ""]) assert.deepEqual(parseOrderOptions(none), {});
    });

    it("rejects anything that is not a JSON object", () => {
        assert.throws(() => parseOrderOptions("{ nope"), /options must be valid JSON/);
        for (const bad of ["[1]", "5", "null", '"text"', 5, [1]]) {
            assert.throws(() => parseOrderOptions(bad), /options must be/, String(bad));
        }
        assert.throws(() => parseOrderOptions("x".repeat(17 * 1024)), /too large/);
    });
});
