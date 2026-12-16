import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

function stop(message) {
  console.error(message);
  process.exit(1);
}

function defaultPath() {
  const downloads = join(homedir(), "Downloads");
  const named = join(downloads, "google-drive.json");
  if (existsSync(named)) return named;
  const matches = existsSync(downloads)
    ? readdirSync(downloads).filter(name => /^client_secret_.*\.apps\.googleusercontent\.com\.json$/i.test(name))
    : [];
  if (matches.length > 1) stop("Multiple Google clients found. Run npm run drive:setup -- \"/path/to/your/client.json\"");
  return matches.length ? join(downloads, matches[0]) : named;
}

const path = process.argv[2] || defaultPath();
let installed;
try {
  installed = JSON.parse(readFileSync(path, "utf8"))?.installed;
} catch (error) {
  if (error.code === "ENOENT") {
    stop(`File not found: ${path}\nDownload the Desktop app JSON from https://console.cloud.google.com/auth/clients and save it as ~/Downloads/google-drive.json. Then run npm run drive:setup.`);
  }
  stop("Could not read the client JSON. Check the file format and permissions.");
}
if (!installed?.client_id || !installed.client_secret) stop("Choose a Desktop app OAuth client.");
const { client_id, client_secret, project_id } = installed;
const project = project_id || client_id.split("-")[0];
const apiPage = "https://console.cloud.google.com/apis/library/drive.googleapis.com?project=" + encodeURIComponent(project);
console.log("Google Cloud project:", project);
const env = ".env.local";
if (existsSync(env) && /^\s*GOOGLE_DRIVE_CONFIG\s*=/m.test(readFileSync(env, "utf8"))) {
  throw new Error("Back up and remove the existing GOOGLE_DRIVE_CONFIG line before reconnecting.");
}
const state = randomBytes(32).toString("hex");
const verifier = randomBytes(48).toString("base64url");
const server = createServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const redirect_uri = `http://127.0.0.1:${server.address().port}/`;
const params = new URLSearchParams({
  client_id, redirect_uri, state, response_type: "code", access_type: "offline", prompt: "consent",
  scope: "https://www.googleapis.com/auth/drive.file",
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  code_challenge_method: "S256",
});
console.log("Open this link on this computer and authorize your storage account:");
console.log("https://accounts.google.com/o/oauth2/v2/auth?" + params);
const code = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Authorization timed out")), 300000);
  server.on("request", (req, res) => {
    const query = new URL(req.url, redirect_uri).searchParams;
    if (query.get("state") !== state) return res.writeHead(400).end();
    clearTimeout(timer);
    res.end("Return to the terminal to check setup.");
    if (query.get("code")) resolve(query.get("code"));
    else reject(new Error("Authorization declined"));
  });
}).finally(() => server.close());

const auth = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  body: new URLSearchParams({
    client_id, client_secret, code, redirect_uri, code_verifier: verifier, grant_type: "authorization_code",
  }),
});
const { access_token, refresh_token } = await auth.json();
if (!auth.ok || !refresh_token) throw new Error("Google did not grant offline access.");
const response = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
  method: "POST",
  headers: { Authorization: "Bearer " + access_token, "Content-Type": "application/json" },
  body: JSON.stringify({ name: "Game Tracker Photos", mimeType: "application/vnd.google-apps.folder" }),
});
if (!response.ok) {
  const body = await response.json().catch(() => null);
  const error = body?.error;
  const reason = error?.details?.find(detail => detail.reason)?.reason
    || error?.errors?.[0]?.reason || error?.status || response.statusText;
  console.error(`Drive folder creation failed (HTTP ${response.status}, ${reason}).`);
  if (error?.message) console.error(error.message);
  if (["SERVICE_DISABLED", "accessNotConfigured"].includes(reason)) {
    stop(`Enable Google Drive API for ${project} at ${apiPage}\nWait a few minutes, then run npm run drive:setup again.`);
  }
  stop("Check the Drive API settings for this project at " + apiPage);
}
const { id: folder } = await response.json();
const config = JSON.stringify({ client_id, client_secret, refresh_token, folder });
appendFileSync(env, "\nGOOGLE_DRIVE_CONFIG='" + config + "'\n", { mode: 0o600 });
console.log("Created Game Tracker Photos and saved server credentials in .env.local. Restart Next.js.");
