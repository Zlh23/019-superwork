import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** projects/ 根目录：当前项目目录的上一级；Backend ENV 不改变项目边界。 */
export const PROJECTS_ROOT = path.resolve(HERE, "../../../..");
