import jwt from "jsonwebtoken";

// HS256 needs a key of at least 256 bits. A shorter secret is ignored instead of trusted.
export const MIN_SECRET_LENGTH = 32;
const ALGORITHMS = ["HS256"];

// Read on every call, so it does not matter whether dotenv loaded before this module.
function configuredSecret() {
  const value = process.env.APP_AUTH_SECRET_KEY;
  return typeof value === "string" && value.length >= MIN_SECRET_LENGTH
    ? value
    : null;
}

function requireSecret() {
  const secret = configuredSecret();
  if (!secret) {
    throw new Error(
      `APP_AUTH_SECRET_KEY must be set to at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  return secret;
}

/**
 * Says how the secret is set up, and warns when it is not as safe as it should be. Call it once
 * at startup. Returns "missing" or "ready".
 */
export function reportAuthSetup() {
  if (!configuredSecret()) {
    console.warn(
      `[auth] APP_AUTH_SECRET_KEY is missing or shorter than ${MIN_SECRET_LENGTH} characters, so logins cannot be signed. Create one with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`,
    );
    return "missing";
  }
  return "ready";
}

/** Signs a login token with APP_AUTH_SECRET_KEY. */
export function signToken(payload, options) {
  return jwt.sign(payload, requireSecret(), {
    algorithm: "HS256",
    ...options,
  });
}

/** Returns the payload of a valid token and throws otherwise. */
export function verifyToken(token) {
  return jwt.verify(token, requireSecret(), { algorithms: ALGORITHMS });
}

// The token of an Authorization header, with or without the "Bearer " prefix.
function extractToken(header) {
  let token = header;
  // Check if token starts with 'Bearer ' and remove the prefix if it does
  if (token.startsWith("Bearer ")) {
    token = token.slice(7).trim(); // Remove the 'Bearer ' prefix
    const parts = token.split(" ");
    token = parts[0];
  }
  return token;
}

export const authenticateToken = (req, res, next) => {
  const header = req.headers["authorization"];
  if (!header) return res.status(401).json({ message: "Login required" });

  try {
    req.user = verifyToken(extractToken(header));
  } catch {
    return res.status(403).json({ message: "Invalid token" });
  }
  next();
};

/**
 * For routes that anybody may call but that answer differently for a logged in user (the task
 * list: admins also see test tasks). A valid token sets `req.user`; no token, or a token that is
 * invalid or expired, is simply an anonymous visitor, so a stale token in the browser never breaks
 * a public page. Never use it where a login is needed: that is `authenticateToken`.
 */
export const optionalAuthentication = (req, _res, next) => {
  const header = req.headers["authorization"];
  if (header) {
    try {
      req.user = verifyToken(extractToken(header));
    } catch {
      // anonymous
    }
  }
  next();
};

// Middleware to check for roles
export const authorizeRoles = (allowedRoles) => {
  return (req, res, next) => {
    const userRole = req.user?.role;

    if (!userRole) {
      return res
        .status(403)
        .json({ message: "User role not found in the token" });
    }

    if (!allowedRoles.includes(userRole)) {
      return res
        .status(403)
        .json({ message: "Access denied: insufficient permissions" });
    }

    next(); // Role is valid, proceed to the next middleware/route handler
  };
};
