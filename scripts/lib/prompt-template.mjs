import { readFile } from "node:fs/promises";
import path from "node:path";

export async function readPromptSection(root, fileName, sectionName) {
  const promptPath = path.join(root, "scripts", "agents", "prompts", fileName);
  const text = await readFile(promptPath, "utf8");
  const escapedName = sectionName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<!--\\s*prompt:${escapedName}:start\\s*-->([\\s\\S]*?)<!--\\s*prompt:${escapedName}:end\\s*-->`);
  const match = text.match(pattern);
  if (!match) {
    throw new Error(`Missing prompt section "${sectionName}" in ${path.relative(root, promptPath)}`);
  }
  return match[1].trim();
}

export function renderPromptTemplate(template, values) {
  return template.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (match, key) => {
    if (!(key in values)) {
      throw new Error(`Missing prompt template value: ${key}`);
    }
    return String(values[key] ?? "");
  });
}
