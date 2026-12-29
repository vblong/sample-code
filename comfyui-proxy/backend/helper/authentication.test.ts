import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
    authenticateToken,
    MIN_SECRET_LENGTH,
    optionalAuthentication,
    reportAuthSetup,
    signToken,
    verifyToken,
} from "./authentication.js";

// jsonwebtoken ships no type declarations, and the helper under test is plain JavaScript.
const jwt = createRequire(import.meta.url)("jsonwebtoken");

const SECRET = "a".repeat(48);
const OTHER = "b".repeat(48);
const payload = { id: 7, email: "a@example.test", role: "user" };

const saved = process.env["APP_AUTH_SECRET_KEY"];
const setEnv = (secret?: string) => {
    if (secret === undefined) delete process.env["APP_AUTH_SECRET_KEY"];
    else process.env["APP_AUTH_SECRET_KEY"] = secret;
};

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const throws = (token: string) => assert.throws(() => verifyToken(token));

// Collects what is written with console.warn
const captureWarnings = () => {
    const warn = mock.method(console, "warn", () => undefined);
    return { calls: () => warn.mock.calls.map((c) => String(c.arguments[0])), restore: () => warn.mock.restore() };
};

beforeEach(() => setEnv());
afterEach(() => {
    setEnv(saved);
    mock.restoreAll();
});

describe("without APP_AUTH_SECRET_KEY", () => {
    it("refuses to sign or verify tokens, and says so at startup", () => {
        const warnings = captureWarnings();
        assert.equal(reportAuthSetup(), "missing");
        assert.match(warnings.calls().join(), /missing or shorter than 32/);
        assert.throws(() => signToken(payload));
        throws(jwt.sign(payload, SECRET));
    });

    it("ignores a secret that is too short", () => {
        setEnv("a".repeat(MIN_SECRET_LENGTH - 1));
        assert.equal(reportAuthSetup(), "missing");
        assert.throws(() => signToken(payload));
        throws(jwt.sign(payload, SECRET));
    });
});

describe("with APP_AUTH_SECRET_KEY", () => {
    beforeEach(() => setEnv(SECRET));

    it("signs and verifies with it", () => {
        const token = signToken(payload, { expiresIn: "1h" });
        assert.equal((jwt.verify(token, SECRET) as any).email, "a@example.test");
        assert.equal((verifyToken(token) as any).id, 7);
    });

    it("accepts an exact minimum length", () => {
        setEnv("c".repeat(MIN_SECRET_LENGTH));
        const token = signToken(payload);
        assert.doesNotThrow(() => jwt.verify(token, "c".repeat(MIN_SECRET_LENGTH)));
    });

    it("refuses tokens signed with another secret, expired ones and tampered ones", () => {
        throws(jwt.sign(payload, OTHER));
        throws(jwt.sign(payload, SECRET, { expiresIn: -10 }));

        const good = signToken(payload, { expiresIn: "1h" });
        const [head, , sig] = good.split(".");
        throws(`${head}.${b64({ ...payload, role: "admin" })}.${sig}`);
        throws(good.slice(0, -3) + "xyz");
        throws("");
        throws("not.a.token");
    });

    it("pins HS256: no 'none' algorithm and no other HMAC variant", () => {
        throws(`${b64({ alg: "none", typ: "JWT" })}.${b64({ ...payload, role: "admin" })}.`);
        throws(jwt.sign(payload, SECRET, { algorithm: "HS512" }));
        throws(jwt.sign(payload, SECRET, { algorithm: "HS384" }));
    });

    it("keeps the claims the app reads", () => {
        const decoded = verifyToken(signToken(payload, { expiresIn: "168h" })) as any;
        assert.deepEqual([decoded.id, decoded.email, decoded.role], [7, "a@example.test", "user"]);
        assert.ok(decoded.exp - decoded.iat === 168 * 3600);
    });
});

describe("reportAuthSetup", () => {
    it("tells each state, and the ready state warns about nothing", () => {
        const warnings = captureWarnings();
        assert.equal(reportAuthSetup(), "missing");
        setEnv(SECRET);
        assert.equal(reportAuthSetup(), "ready");
        const text = warnings.calls();
        assert.equal(text.length, 1);
        assert.match(text[0]!, /missing or shorter than 32/);
    });

    it("never prints a secret", () => {
        const warnings = captureWarnings();
        setEnv(SECRET);
        reportAuthSetup();
        setEnv();
        reportAuthSetup();
        const text = warnings.calls().join(" ");
        assert.ok(!text.includes(SECRET));
    });
});

describe("optionalAuthentication", () => {
    const run = (authorization?: string) => {
        const out: { next: number; req: any; answered: boolean } = {
            next: 0,
            answered: false,
            req: { headers: authorization === undefined ? {} : { authorization } },
        };
        const res = {
            status() {
                out.answered = true;
                return this;
            },
            json() {
                out.answered = true;
                return this;
            },
        };
        optionalAuthentication(out.req, res, () => (out.next += 1));
        return out;
    };

    beforeEach(() => setEnv(SECRET));

    it("lets a visitor without a token through, as nobody", () => {
        const out = run();
        assert.deepEqual([out.next, out.answered, out.req.user], [1, false, undefined]);
    });

    it("sets the user for a valid token, with or without the Bearer prefix", () => {
        const token = signToken(payload, { expiresIn: "1h" });
        for (const header of [token, `Bearer ${token}`, `Bearer ${token} extra`]) {
            const out = run(header);
            assert.deepEqual([out.next, out.answered, out.req.user?.id], [1, false, 7], header.slice(0, 12));
        }
    });

    it("treats an invalid, forged or expired token as nobody, and never answers", () => {
        const expired = signToken(payload, { expiresIn: -10 });
        for (const header of ["garbage", "Bearer ", jwt.sign(payload, OTHER), expired]) {
            const out = run(header);
            assert.deepEqual([out.next, out.answered, out.req.user], [1, false, undefined], header.slice(0, 12));
        }
    });

    it("does not turn an error of the next handler into an anonymous visit", () => {
        const req: any = { headers: {} };
        assert.throws(
            () => optionalAuthentication(req, {}, () => { throw new Error("handler failed"); }),
            /handler failed/,
        );
    });
});

describe("authenticateToken", () => {
    const run = (authorization?: string) => {
        const out: { status?: number; body?: unknown; next: number; req: any } = { next: 0, req: { headers: authorization === undefined ? {} : { authorization } } };
        const res = {
            status(code: number) {
                out.status = code;
                return this;
            },
            json(body: unknown) {
                out.body = body;
                return this;
            },
        };
        authenticateToken(out.req, res, () => (out.next += 1));
        return out;
    };

    beforeEach(() => setEnv(SECRET));

    it("asks for a login when there is no token", () => {
        const out = run();
        assert.deepEqual([out.status, out.body, out.next], [401, { message: "Login required" }, 0]);
    });

    it("lets a valid token through, with or without the Bearer prefix, and sets the user", () => {
        const token = signToken(payload, { expiresIn: "1h" });
        for (const header of [token, `Bearer ${token}`, `Bearer ${token} extra`]) {
            const out = run(header);
            assert.equal(out.next, 1, header.slice(0, 12));
            assert.equal(out.status, undefined);
            assert.equal(out.req.user.id, 7);
        }
    });

    it("answers an invalid token with 403, as before, and never calls next", () => {
        for (const header of ["garbage", "Bearer garbage", jwt.sign(payload, OTHER)]) {
            const out = run(header);
            assert.deepEqual([out.status, out.body, out.next], [403, { message: "Invalid token" }, 0], header.slice(0, 12));
            assert.equal(out.req.user, undefined);
        }
    });

    it("does not turn an error of the next handler into 'Invalid token'", () => {
        const token = signToken(payload, { expiresIn: "1h" });
        const req: any = { headers: { authorization: token } };
        const res = { status: () => assert.fail("answered"), json: () => assert.fail("answered") };
        assert.throws(
            () => authenticateToken(req, res, () => { throw new Error("handler failed"); }),
            /handler failed/,
        );
    });
});
