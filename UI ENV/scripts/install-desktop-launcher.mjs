import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const uiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectDir = path.resolve(uiDir, "..");
const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
const applicationsDir = path.join(dataHome, "applications");
const iconsDir = path.join(dataHome, "icons", "hicolor", "scalable", "apps");
const launcherPath = path.join(applicationsDir, "my-alpha-workspace.desktop");
const iconPath = path.join(iconsDir, "my-alpha-workspace.svg");
const launchScript = path.join(uiDir, "scripts", "launch-desktop.sh");
const sourceIcon = path.join(uiDir, "src", "Layout", "Desktop", "my-alpha-workspace.svg");

fs.mkdirSync(applicationsDir, { recursive: true });
fs.mkdirSync(iconsDir, { recursive: true });
fs.copyFileSync(sourceIcon, iconPath);
fs.chmodSync(launchScript, 0o755);
const quote = (value) => `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
const desktopEntry = [
  "[Desktop Entry]",
  "Version=1.0",
  "Type=Application",
  "Name=My Alpha Workspace",
  "Comment=Open the 010 Alpha Workspace desktop window",
  `Exec=${quote(launchScript)}`,
  `Path=${projectDir}`,
  `Icon=${iconPath}`,
  "Terminal=false",
  "StartupNotify=true",
  "Categories=Development;IDE;",
  "Keywords=Alpha;Workspace;010;",
  "",
].join("\n");
fs.writeFileSync(launcherPath, desktopEntry, { mode: 0o644 });
console.log(`Installed application menu entry: ${launcherPath}`);
console.log("Search the desktop application menu for: My Alpha Workspace");
