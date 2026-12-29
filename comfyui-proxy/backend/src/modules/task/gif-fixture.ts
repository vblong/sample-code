// Builds animated GIFs for tests, because sharp cannot create them from frames. Every frame is a
// flat gray; the palette is the 256 grays, so a frame's color is its gray level.

const le16 = (n: number) => [n & 255, (n >> 8) & 255];

// GIF's variant of LZW with 8-bit pixels. The dictionary is cleared long before the codes need
// more than 9 bits, which keeps the encoder free of the code size bookkeeping.
function lzw(pixels: Uint8Array): number[] {
    const CLEAR = 256;
    const END = 257;
    const out: number[] = [];
    let bits = 0;
    let count = 0;
    const emit = (code: number) => {
        bits |= code << count;
        count += 9;
        while (count >= 8) {
            out.push(bits & 255);
            bits >>>= 8;
            count -= 8;
        }
    };

    let dict = new Map<number, number>();
    let next = 258;
    emit(CLEAR);
    let prefix = pixels[0] as number;
    for (let i = 1; i < pixels.length; i++) {
        const c = pixels[i] as number;
        const key = (prefix << 8) | c;
        const found = dict.get(key);
        if (found !== undefined) {
            prefix = found;
            continue;
        }
        emit(prefix);
        if (next < 500) dict.set(key, next++);
        else {
            emit(CLEAR);
            dict = new Map();
            next = 258;
        }
        prefix = c;
    }
    emit(prefix);
    emit(END);
    if (count > 0) out.push(bits & 255);
    return out;
}

export interface GifOptions {
    width: number;
    height: number;
    // The gray level (0-255) of each frame.
    frames: number[];
    // Delay of every frame in hundredths of a second.
    delay?: number;
    // 0 is forever.
    loop?: number;
}

export function buildGif({ width, height, frames, delay = 10, loop = 0 }: GifOptions): Buffer {
    const bytes: number[] = [...Buffer.from("GIF89a", "latin1"), ...le16(width), ...le16(height), 0xf7, 0, 0];
    for (let i = 0; i < 256; i++) bytes.push(i, i, i);
    // Loop count: the extension that makes a gif an animation that repeats.
    bytes.push(0x21, 0xff, 0x0b, ...Buffer.from("NETSCAPE2.0", "latin1"), 0x03, 0x01, ...le16(loop), 0x00);

    const pixels = new Uint8Array(width * height);
    for (const gray of frames) {
        pixels.fill(gray);
        bytes.push(0x21, 0xf9, 0x04, 0x00, ...le16(delay), 0x00, 0x00);
        bytes.push(0x2c, ...le16(0), ...le16(0), ...le16(width), ...le16(height), 0x00);
        bytes.push(8);
        const data = lzw(pixels);
        for (let i = 0; i < data.length; i += 255) {
            const block = data.slice(i, i + 255);
            bytes.push(block.length, ...block);
        }
        bytes.push(0x00);
    }
    bytes.push(0x3b);
    return Buffer.from(bytes);
}
