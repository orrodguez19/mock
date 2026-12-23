// mock.js — mock local del protocolo toDus (reserve + register), en Node.
// Env:
//   LISTEN_ADDR    default "127.0.0.1:8080"
//   EXPECTED_CODE  si está definido, activa modo "sin reserve":
//                  register acepta cualquier clientToken y compara contra este code.

const http = require("http");
const crypto = require("crypto");

const LISTEN_ADDR = process.env.LISTEN_ADDR || "127.0.0.1:8080";
const EXPECTED_CODE = process.env.EXPECTED_CODE || "";

const WANT_UA = "ToDus 2.0.0 Auth";
const WANT_ORIGIN = "https://web.todus.cu";
const WANT_XRW = "XMLHttpRequest";

const pending = new Map(); // clientToken -> code

function readVarint(buf, start) {
  let v = 0, shift = 0, i = start;
  while (i < buf.length) {
    const c = buf[i];
    v |= (c & 0x7f) << shift;
    i++;
    if ((c & 0x80) === 0) return [v, i - start];
    shift += 7;
  }
  return [0, 0];
}

function parseStringFields(buf) {
  const out = {};
  let i = 0;
  while (i < buf.length) {
    const [key, n1] = readVarint(buf, i);
    if (n1 === 0) break;
    i += n1;
    const field = key >>> 3;
    const wire = key & 0x7;
    if (wire !== 2) break;
    const [len, n2] = readVarint(buf, i);
    if (n2 === 0) break;
    i += n2;
    if (i + len > buf.length) break;
    out[field] = buf.slice(i, i + len).toString("utf8");
    i += len;
  }
  return out;
}

function varint(n) {
  const out = [];
  while (n > 0x7f) {
    out.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  out.push(n & 0x7f);
  return Buffer.from(out);
}

function sf(field, str) {
  const b = Buffer.from(str, "utf8");
  return Buffer.concat([
    Buffer.from([(field << 3) | 2]),
    varint(b.length),
    b,
  ]);
}

function sendText(res, status, msg) {
  res.writeHead(status, { "Content-Type": "text/plain" });
  res.end(msg);
}

function checkHeaders(req) {
  if (req.method !== "POST") return "method not allowed";
  if (req.headers["content-type"] !== "application/octet-stream") return "bad content-type";
  if (req.headers["x-requested-with"] !== WANT_XRW) return "missing X-Requested-With";
  if (req.headers["user-agent"] !== WANT_UA) return "bad user-agent";
  if (req.headers["origin"] !== WANT_ORIGIN) return "bad origin";
  return null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function handleReserve(req, res) {
  const err = checkHeaders(req);
  if (err) return sendText(res, 400, err);

  const body = await readBody(req);
  const fields = parseStringFields(body);
  const username = fields[1];
  const clientToken = fields[2];
  if (!username || !clientToken) {
    return sendText(res, 400, "missing username/clientToken");
  }
  if (username.length !== 10 || !username.startsWith("535")) {
    return sendText(res, 400, "username must be 10 digits starting with 535");
  }

  const code = String(Date.now() % 1000000).padStart(6, "0");
  pending.set(clientToken, code);
  console.log(`[mock] reserve username=${username} clientToken=${clientToken} -> code=${code}`);

  const resp = sf(1, code);
  res.writeHead(200, { "Content-Type": "application/octet-stream" });
  res.end(resp);
}

async function handleRegister(req, res) {
  const err = checkHeaders(req);
  if (err) return sendText(res, 400, err);

  const body = await readBody(req);
  const fields = parseStringFields(body);
  const username = fields[1];
  const clientToken = fields[2];
  const code = fields[3];
  if (!username || !clientToken || !code) {
    return sendText(res, 400, "missing fields");
  }

  if (EXPECTED_CODE) {
    if (code !== EXPECTED_CODE) return sendText(res, 401, "bad code");
  } else {
    const expected = pending.get(clientToken);
    if (!expected) return sendText(res, 404, "no reserve for clientToken");
    if (code !== expected) return sendText(res, 401, "bad code");
  }

  const suffix = clientToken.slice(0, 8);
  const passwd = "mock-passwd-" + suffix;
  const inner = sf(1, username);
  const resp = Buffer.concat([
    sf(1, passwd),
    Buffer.from([(2 << 3) | 2]),
    varint(inner.length),
    inner,
  ]);
  res.writeHead(200, { "Content-Type": "application/octet-stream" });
  res.end(resp);
  console.log(`[mock] register OK username=${username} clientToken=${clientToken}`);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === "/healthz") {
      res.writeHead(200);
      return res.end("ok");
    }
    if (req.url === "/v2/auth/users.reserve") return await handleReserve(req, res);
    if (req.url === "/v2/auth/users.register") return await handleRegister(req, res);
    sendText(res, 404, "not found");
  } catch (e) {
    console.error("server error:", e);
    sendText(res, 500, "internal error");
  }
});

const [host, portStr] = LISTEN_ADDR.split(":");
const port = parseInt(portStr || "8080", 10);
server.listen(port, host || "127.0.0.1", () => {
  console.log(`[mock] escuchando en ${host || "127.0.0.1"}:${port}`);
  if (EXPECTED_CODE) console.log(`[mock] modo SIN RESERVE activo, EXPECTED_CODE=${EXPECTED_CODE}`);
});