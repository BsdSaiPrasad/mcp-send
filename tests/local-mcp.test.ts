import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("Local MCP connects over stdio, validates input, and sends with the shared core", async () => {
  const client = new Client({ name: "mcp-send-local-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      "--no-env-file",
      "--preload",
      "./tests/fixtures/mock-telegram.ts",
      "packages/local-mcp/src/index.ts",
    ],
    env: { TELEGRAM_BOT_TOKEN: "fixture-bot-token" },
    stderr: "pipe",
  });

  try {
    await client.connect(transport);
    expect(client.getServerVersion()?.name).toBe("mcp-send-local");
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(["telegram"]);
    expect(tools[0]?.inputSchema.required).toEqual(["chatId", "message"]);

    const invalid = await client.callTool({
      name: "telegram",
      arguments: { chatId: "123", message: "" },
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.content).toEqual([
      { type: "text", text: expect.stringContaining("Message is required") },
    ]);

    const sent = await client.callTool({
      name: "telegram",
      arguments: { chatId: "123", message: "Hello" },
    });
    expect(sent.structuredContent).toEqual({ ok: true, chatId: "123", messageId: 42 });
  } finally {
    await client.close();
  }
});
