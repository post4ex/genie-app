#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const rootDir = path.resolve(__dirname, "..");
const pkgPath = path.join(rootDir, "package.json");
const appJsonPath = path.join(rootDir, "app.json");
const aboutPath = path.join(rootDir, "components", "AboutAppPanel.js");
const changelogPath = path.join(rootDir, "CHANGELOG.md");

// 1. Parse CLI arguments
const args = process.argv.slice(2);
const isMinor = args.includes("--minor");
const isMajor = args.includes("--major");
const isOtaOnly = args.includes("--ota") || args.includes("--ota-only");
const customNotesIdx = args.indexOf("--notes");
const customNotes = customNotesIdx !== -1 && args[customNotesIdx + 1] ? args[customNotesIdx + 1].split(";") : null;

// 2. Read current metadata
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));

const currentVer = pkg.version || "1.0.0";
const [major, minor, patch] = currentVer.split(".").map(Number);

let newVer = currentVer;
let currentCode = appJson.expo?.android?.versionCode || 1;
let newCode = currentCode;

if (!isOtaOnly) {
  if (isMajor) {
    newVer = `${major + 1}.0.0`;
  } else if (isMinor) {
    newVer = `${major}.${minor + 1}.0`;
  } else {
    newVer = `${major}.${minor}.${(patch || 0) + 1}`;
  }
  newCode = currentCode + 1;
}

console.log(`\n🚀 [Release Automation] Upgrading ${currentVer} ➔ ${newVer} (versionCode: ${currentCode} ➔ ${newCode})`);

// 3. Extract recent git commits for release notes
let recentChanges = [];
if (customNotes) {
  recentChanges = customNotes.map(s => s.trim()).filter(Boolean);
} else {
  try {
    const rawCommits = execSync("git log -n 5 --pretty=format:%s", { cwd: rootDir, encoding: "utf8" });
    recentChanges = rawCommits
      .split("\n")
      .map(s => s.trim())
      .filter(s => s && !s.startsWith("chore(release)") && !s.startsWith("Merge"));
  } catch (_) {}
}
if (recentChanges.length === 0) {
  recentChanges = ["Feature updates and performance improvements", "Sync pipeline stabilization"];
}

// 4. Update package.json
pkg.version = newVer;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
console.log("✅ Updated package.json");

// 5. Update app.json
if (appJson.expo) {
  appJson.expo.version = newVer;
  if (!appJson.expo.runtimeVersion) appJson.expo.runtimeVersion = "58.0.0";
  if (!appJson.expo.android) appJson.expo.android = {};
  appJson.expo.android.versionCode = newCode;
}
fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2) + "\n");
console.log("✅ Updated app.json (version & versionCode)");

// 6. Update AboutAppPanel.js UPDATE_HISTORY
if (fs.existsSync(aboutPath)) {
  let aboutCode = fs.readFileSync(aboutPath, "utf8");
  const todayStr = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const entryType = isOtaOnly ? "OTA Update" : "Native & OTA Release";
  const tagColor = isOtaOnly ? "#3b82f6" : "#16a34a";
  const tagBg = isOtaOnly ? "#dbeafe" : "#dcfce7";

  const changesList = recentChanges.map(c => `      ${JSON.stringify(c)},`).join("\n");
  const newEntry = `  {
    version: "v${newVer}",
    date: "${todayStr}",
    type: "${entryType}",
    tagColor: "${tagColor}",
    tagBg: "${tagBg}",
    changes: [
${changesList}
    ],
  },`;

  if (aboutCode.includes("const UPDATE_HISTORY = [")) {
    aboutCode = aboutCode.replace("const UPDATE_HISTORY = [", `const UPDATE_HISTORY = [\n${newEntry}`);
    fs.writeFileSync(aboutPath, aboutCode);
    console.log("✅ Updated AboutAppPanel.js history");
  }
}

// 7. Update CHANGELOG.md
if (fs.existsSync(changelogPath)) {
  let changelog = fs.readFileSync(changelogPath, "utf8");
  const todayISO = new Date().toISOString().split("T")[0];
  const mdHeader = `## [${newVer}] - ${todayISO}\n\n${recentChanges.map(c => `- ${c}`).join("\n")}\n\n`;
  changelog = mdHeader + changelog;
  fs.writeFileSync(changelogPath, changelog);
  console.log("✅ Updated CHANGELOG.md");
}

// 8. Bundle OTA on the fly
console.log("\n📦 Exporting JS Bundle & Generating OTA Manifest on the fly...");
try {
  execSync("npx expo export --platform android", { cwd: rootDir, stdio: "inherit" });
  execSync("python3 generate_ota_manifest.py", { cwd: rootDir, stdio: "inherit" });
  console.log("✅ Generated dist/android-index.json OTA manifest");
} catch (err) {
  console.warn("⚠️ Bundle export warning:", err.message);
}

console.log(`\n🎉 Version v${newVer} ready!`);
console.log(`To commit & push to GitHub for automatic APK build & Release:\n`);
console.log(`  git add .`);
console.log(`  git commit -m "release: v${newVer}"`);
console.log(`  git push origin main\n`);
