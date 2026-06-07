import { readBody, rootDir, sendError, sendJson } from "./common.mjs";
import { readDailyRunConfig, writeDailyRunConfig } from "../lib/category-preferences.mjs";

export async function handleSettingsApi(req, res, pathname) {
  if (pathname !== "/api/settings/daily-run") return false;

  if (req.method === "GET") {
    sendJson(res, 200, await readDailyRunConfig(rootDir));
    return true;
  }

  if (req.method === "POST") {
    const body = await readBody(req);
    sendJson(res, 200, await writeDailyRunConfig(rootDir, {
      categoryWeights: body.categoryWeights
    }));
    return true;
  }

  sendError(res, 405, "Method not allowed");
  return true;
}
