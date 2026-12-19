import { createClerkClient } from "@clerk/backend";
import { protectedResourceMetadataHandler } from "@clerk/mcp-tools/hono";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Hono, type Context } from "hono";

import { sendTelegramMessage, telegramMessageInputSchema } from "mcp-send-core";

const clerkPublishableKey = process.env.CLERK_PUBLISHABLE_KEY;
const clerkSecretKey = process.env.CLERK_SECRET_KEY;
const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN;

if (!clerkPublishableKey) {
  throw new Error("CLERK_PUBLISHABLE_KEY environment variable is required");
}

if (!clerkSecretKey) {
  throw new Error("CLERK_SECRET_KEY environment variable is required");
}

if (!telegramBotToken) {
  throw new Error("TELEGRAM_BOT_TOKEN environment variable is required");
}

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer from 1 to 65535");
}

const resourceUrl = URL.parse(process.env.MCP_RESOURCE_URL ?? `http://localhost:${port}/mcp`);
const loopbackHosts = ["localhost", "127.0.0.1", "[::1]"];
const isLocalHttp =
  resourceUrl?.protocol === "http:" && loopbackHosts.includes(resourceUrl.hostname);
if (
  !resourceUrl ||
  resourceUrl.href !== `${resourceUrl.origin}/mcp` ||
  (!isLocalHttp && resourceUrl.protocol !== "https:")
) {
  throw new Error("MCP_RESOURCE_URL must be an HTTPS or loopback HTTP URL ending in /mcp");
}

const clerkClient = createClerkClient({
  publishableKey: clerkPublishableKey,
  secretKey: clerkSecretKey,
});

function createServer(botToken: string) {
  const server = new McpServer({
    name: "mcp-send-remote",
    version: "0.0.0",
  });

  server.registerTool(
    "telegram",
    {
      title: "Telegram",
      description: "Send a Telegram message.",
      inputSchema: telegramMessageInputSchema.shape,
    },
    async (input) => {
      const result = await sendTelegramMessage({ ...input, botToken });

      return {
        content: [
          {
            type: "text",
            text: `Sent Telegram message ${result.messageId} to chat ${result.chatId}`,
          },
        ],
        structuredContent: result,
      };
    },
  );

  return server;
}

const app = new Hono();
const metadataPath = "/.well-known/oauth-protected-resource/mcp";
const metadataUrl = new URL(metadataPath, resourceUrl);

app.use("*", async (context, next) => {
  const host = context.req.header("Host")?.toLowerCase() ?? new URL(context.req.url).host;
  const origin = context.req.header("Origin");

  if (host !== resourceUrl.host || (origin !== undefined && origin !== resourceUrl.origin)) {
    return context.json({ error: "Request host or origin is not allowed" }, 403);
  }

  await next();
});

function unauthorizedMcpResponse(context: Context) {
  context.header("WWW-Authenticate", `Bearer resource_metadata="${metadataUrl}"`);
  return context.json({ error: "Unauthorized" }, 401);
}

app.on(
  ["GET", "OPTIONS"],
  metadataPath,
  protectedResourceMetadataHandler({ resourceUrl: resourceUrl.href }),
);

app.post("/mcp", async (context) => {
  const authorization = context.req.header("authorization");

  if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) {
    return unauthorizedMcpResponse(context);
  }

  try {
    const requestState = await clerkClient.authenticateRequest(context.req.raw, {
      acceptsToken: "oauth_token",
      audience: resourceUrl.href,
    });

    if (!requestState.isAuthenticated) {
      return unauthorizedMcpResponse(context);
    }
  } catch {
    return unauthorizedMcpResponse(context);
  }

  const server = createServer(telegramBotToken);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(context.req.raw);
  } finally {
    await server.close();
  }
});

app.all("/mcp", (context) => context.body(null, 405, { Allow: "POST" }));
app.notFound((context) => context.json({ error: "Not found" }, 404));

export default {
  hostname: process.env.HOST ?? "127.0.0.1",
  port,
  fetch: app.fetch,
};
