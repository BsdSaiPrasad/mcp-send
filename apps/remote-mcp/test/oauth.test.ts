import { expect, mock, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const authenticateRequest = mock(
  async (request: Request, _options: { audience: string; acceptsToken: string }) => {
    return { isAuthenticated: request.headers.get("Authorization") === "Bearer fixture-valid" };
  },
);

mock.module("@clerk/backend", () => ({ createClerkClient: () => ({ authenticateRequest }) }));

test("Remote MCP challenges clients, verifies the OAuth audience, and serves the Telegram tool", async () => {
  const actualFetch = globalThis.fetch;
  let handleRequest: (request: Request) => Response | Promise<Response> = () =>
    new Response(null, { status: 503 });
  const listener = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => handleRequest(request),
  });
  const endpoint = new URL(`http://localhost:${listener.port}/mcp`);
  const metadataUrl = new URL("/.well-known/oauth-protected-resource/mcp", endpoint);
  const client = new Client({ name: "mcp-send-remote-test", version: "1.0.0" });
  const fakeEnvironment = {
    CLERK_PUBLISHABLE_KEY:
      "pk_test_" + Buffer.from("example.clerk.accounts.dev$").toString("base64"),
    CLERK_SECRET_KEY: "sk_test_fixture",
    TELEGRAM_BOT_TOKEN: "fixture-bot-token",
    MCP_RESOURCE_URL: endpoint.href,
  };
  const originalEnvironment = Object.entries(fakeEnvironment).map(([name, value]) => {
    const previous = process.env[name];
    process.env[name] = value;
    return [name, previous] as const;
  });

  const telegramRequest = mock(async (input: string, options?: RequestInit) => {
    expect(input).toBe("https://api.telegram.org/botfixture-bot-token/sendMessage");
    expect(JSON.parse(String(options?.body))).toEqual({ chat_id: "123", text: "Hello" });
    return Response.json({ ok: true, result: { message_id: 42 } });
  });

  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin === endpoint.origin) return actualFetch(input, init);
      if (url.origin === "https://api.telegram.org") return telegramRequest(url.href, init);
      throw new Error(`Unexpected request to ${url.origin}`);
    },
    { preconnect: () => undefined },
  );

  try {
    handleRequest = (await import("../src/index")).default.fetch;
    const challenge = await fetch(endpoint, { method: "POST" });
    expect(challenge.status).toBe(401);
    expect(challenge.headers.get("WWW-Authenticate")).toBe(
      `Bearer resource_metadata="${metadataUrl}"`,
    );
    expect(authenticateRequest).not.toHaveBeenCalled();

    const disallowedOrigin = await fetch(endpoint, {
      method: "POST",
      headers: { Origin: "https://unrelated.example" },
    });
    expect(disallowedOrigin.status).toBe(403);
    expect(authenticateRequest).not.toHaveBeenCalled();

    const metadata = await fetch(metadataUrl);
    expect(metadata.status).toBe(200);
    expect(await metadata.json()).toMatchObject({
      resource: endpoint.href,
      authorization_servers: ["https://example.clerk.accounts.dev"],
    });

    const denied = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer fixture-denied" },
    });
    expect(denied.status).toBe(401);
    expect(telegramRequest).not.toHaveBeenCalled();

    const transport = new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { Authorization: "Bearer fixture-valid" } },
    });
    await client.connect(transport);
    expect(client.getServerVersion()?.name).toBe("mcp-send-remote");
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(["telegram"]);
    const sent = await client.callTool({
      name: "telegram",
      arguments: { chatId: "123", message: "Hello" },
    });
    expect(sent.structuredContent).toEqual({ ok: true, chatId: "123", messageId: 42 });
    expect(telegramRequest).toHaveBeenCalledTimes(1);
    for (const [, options] of authenticateRequest.mock.calls) {
      expect(options).toEqual({ audience: endpoint.href, acceptsToken: "oauth_token" });
    }
  } finally {
    await client.close();
    await listener.stop(true);
    globalThis.fetch = actualFetch;
    for (const [name, value] of originalEnvironment) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
