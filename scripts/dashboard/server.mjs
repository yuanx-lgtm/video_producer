import { createServer } from "node:http";
import { getArgValue, sendError, sendJson } from "./common.mjs";
import { handleDesignApi } from "./designs.mjs";
import { handleIdeasApi } from "./ideas.mjs";
import { handleSchedulerApi } from "./scheduler.mjs";
import { handleSettingsApi } from "./settings.mjs";
import { readDateState, readState } from "./state.mjs";
import { handleStatic } from "./static-files.mjs";
import { handleTaskApi } from "./tasks.mjs";
import { handleVideoConfigApi, handleVideoDeleteApi, handleVideoFeedbackApi } from "./videos.mjs";

const port = Number(process.env.PORT ?? getArgValue("port", "5177"));

async function handleApi(req, res, pathname) {
  if (req.method === "GET" && pathname === "/api/state") {
    sendJson(res, 200, await readState());
    return;
  }

  if (await handleDesignApi(req, res, pathname)) return;
  if (await handleSchedulerApi(req, res, pathname)) return;
  if (await handleSettingsApi(req, res, pathname)) return;
  if (await handleVideoConfigApi(req, res, pathname)) return;
  if (await handleVideoDeleteApi(req, res, pathname)) return;
  if (await handleVideoFeedbackApi(req, res, pathname)) return;
  if (await handleTaskApi(req, res, pathname)) return;
  if (await handleIdeasApi(req, res, pathname, readDateState)) return;

  sendError(res, 404, "Unknown API route");
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url.pathname);
    } else {
      await handleStatic(res, url.pathname);
    }
  } catch (error) {
    console.error(error);
    sendError(res, 500, error.message ?? "Internal server error");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Dashboard running at http://127.0.0.1:${port}`);
});
