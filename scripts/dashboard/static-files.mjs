import path from "node:path";
import { dashboardDir, exists, rootDir, sendError, serveStatic } from "./common.mjs";

export async function handleStatic(res, pathname) {
  if (pathname.startsWith("/files/")) {
    const rawRelative = decodeURIComponent(pathname.slice("/files/".length));
    const filePath = path.resolve(rootDir, rawRelative);
    if (!filePath.startsWith(rootDir) || !(await exists(filePath))) {
      sendError(res, 404, "File not found");
      return;
    }
    serveStatic(res, filePath);
    return;
  }

  const route = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.resolve(dashboardDir, `.${route}`);
  if (!filePath.startsWith(dashboardDir) || !(await exists(filePath))) {
    sendError(res, 404, "File not found");
    return;
  }
  serveStatic(res, filePath);
}
