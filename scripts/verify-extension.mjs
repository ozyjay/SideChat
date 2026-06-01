import { readFile } from "node:fs/promises";

const requiredFiles = [
  "manifest.json",
  "src/background/service-worker.js",
  "src/content/content-script.js",
  "src/sidepanel/sidepanel.html",
  "src/sidepanel/sidepanel.js",
  "src/options/options.html",
  "src/options/options.js"
];

for (const file of requiredFiles) {
  await readFile(file, "utf8");
}

const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
const readme = await readFile("README.md", "utf8");
assertEqual(manifest.manifest_version, 3, "manifest_version");
assertEqual(manifest.side_panel.default_path, "src/sidepanel/sidepanel.html", "side_panel.default_path");

if (/\/Users\/|GitHubProjects|cpjjh/.test(readme)) {
  throw new Error("README.md must not contain local machine-specific paths.");
}

const permissions = new Set(manifest.permissions);
for (const permission of ["sidePanel", "storage", "tabs", "scripting"]) {
  if (!permissions.has(permission)) {
    throw new Error(`Missing manifest permission: ${permission}`);
  }
}

const hostPermissions = new Set(manifest.host_permissions);
for (const permission of ["<all_urls>", "http://localhost/*", "http://127.0.0.1/*"]) {
  if (!hostPermissions.has(permission)) {
    throw new Error(`Missing manifest host permission: ${permission}`);
  }
}

console.log("Extension manifest and required files verified.");

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, received ${actual}`);
  }
}
