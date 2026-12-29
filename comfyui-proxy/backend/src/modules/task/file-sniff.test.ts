import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectFileType } from "./file-sniff.js";

const bytes = (...parts: (number[] | string)[]) =>
    Uint8Array.from(
        parts.flatMap((p) => (typeof p === "string" ? [...Buffer.from(p, "latin1")] : p)),
    );
const pad = (n: number) => new Array(n).fill(0);
const detect = (data: Uint8Array) => {
    const found = detectFileType(data);
    return found ? `${found.kind}/${found.ext}/${found.mime}` : null;
};

describe("detectFileType", () => {
    it("recognises images by their signature", () => {
        assert.equal(detect(bytes([0xff, 0xd8, 0xff, 0xe0], pad(20))), "image/jpg/image/jpeg");
        assert.equal(
            detect(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], pad(20))),
            "image/png/image/png",
        );
        assert.equal(detect(bytes("RIFF", pad(4), "WEBPVP8 ")), "image/webp/image/webp");
    });

    it("recognises video containers and tells mov and m4a from mp4", () => {
        assert.equal(detect(bytes(pad(3), [0x20], "ftypisom", pad(8))), "video/mp4/video/mp4");
        assert.equal(detect(bytes(pad(3), [0x20], "ftypmp42", pad(8))), "video/mp4/video/mp4");
        assert.equal(detect(bytes(pad(3), [0x14], "ftypqt  ", pad(8))), "video/mov/video/quicktime");
        assert.equal(detect(bytes(pad(3), [0x20], "ftypM4A ", pad(8))), "audio/m4a/audio/mp4");
        assert.equal(
            detect(bytes([0x1a, 0x45, 0xdf, 0xa3], pad(4), "B\x82\x84webm")),
            "video/webm/video/webm",
        );
    });

    it("recognises audio formats", () => {
        assert.equal(detect(bytes("RIFF", pad(4), "WAVEfmt ")), "audio/wav/audio/wav");
        assert.equal(detect(bytes("fLaC", pad(8))), "audio/flac/audio/flac");
        assert.equal(detect(bytes("OggS", pad(8))), "audio/ogg/audio/ogg");
        assert.equal(detect(bytes("ID3", [3, 0], pad(8))), "audio/mp3/audio/mpeg");
        assert.equal(detect(bytes([0xff, 0xfb, 0x90, 0x00], pad(8))), "audio/mp3/audio/mpeg");
    });

    it("rejects formats that are not accepted, even when they look like media", () => {
        assert.equal(detect(bytes("RIFF", pad(4), "AVI LIST")), null);
        assert.equal(detect(bytes([0x1a, 0x45, 0xdf, 0xa3], pad(4), "B\x82\x88matroska")), null);
        assert.equal(detect(bytes([0xff, 0xf1, 0x50, 0x80], pad(8))), null); // AAC (ADTS)
        assert.equal(detect(bytes("GIF89a", pad(10))), null);
        assert.equal(detect(bytes("BM", pad(20))), null);
    });

    it("rejects scripts, executables and documents renamed to look like media", () => {
        for (const content of [
            "#!/bin/sh\nrm -rf /",
            "<?php system($_GET['c']); ?>",
            "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>",
            "<html><script>alert(1)</script></html>",
            "MZ\x90\x00\x03\x00\x00\x00",
            "%PDF-1.7\n",
            "PK\x03\x04\x14\x00",
            "just some text",
        ]) {
            assert.equal(detect(bytes(content)), null, content.slice(0, 12));
        }
    });

    it("handles empty and very short input", () => {
        assert.equal(detect(new Uint8Array()), null);
        assert.equal(detect(bytes([0xff])), null);
        assert.equal(detect(bytes("RIFF")), null);
        assert.equal(detect(bytes([0, 0, 0, 0x20], "ftyp")), null);
    });
});
