import assert from "node:assert/strict";

const mockFetch: typeof fetch = Object.assign(
  async (input: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(String(input), "https://api.telegram.org/botfixture-bot-token/sendMessage");
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal);
    assert.deepEqual(JSON.parse(String(options.body)), {
      chat_id: process.env.TEST_CHAT_ID ?? "123",
      text: "Hello",
    });

    switch (process.env.TEST_TELEGRAM_REPLY) {
      case "invalid":
        return new Response("Fixture upstream response body", { status: 502 });
      case "rejected":
        return Response.json({ ok: false, description: "Chat not found" }, { status: 400 });
      case "token-in-error":
        return Response.json(
          { ok: false, description: "Rejected fixture-bot-token" },
          { status: 401 },
        );
      default:
        return Response.json({ ok: true, result: { message_id: 42 } });
    }
  },
  { preconnect: () => undefined },
);

globalThis.fetch = mockFetch;
