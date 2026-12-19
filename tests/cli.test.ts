import { expect, test } from "bun:test";

function runCli(args: string[], env: Record<string, string> = {}) {
  return Bun.spawnSync({
    cmd: [
      process.execPath,
      "--no-env-file",
      "--preload",
      "./tests/fixtures/mock-telegram.ts",
      "packages/cli/src/index.ts",
      ...args,
    ],
    env,
  });
}

test("CLI shows the telegram command in help", () => {
  const result = runCli(["--help"]);
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain("telegram <chatId> <message>");
});

test("CLI sends to a negative chat ID after an argument separator", () => {
  const result = runCli(["telegram", "--", "-100123", "Hello"], {
    TELEGRAM_BOT_TOKEN: "fixture-bot-token",
    TEST_CHAT_ID: "-100123",
  });
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain("Sent Telegram message to chat -100123.");
  expect(result.stdout.toString()).toContain("Telegram message ID: 42");
});

test("CLI reports a missing token", () => {
  const result = runCli(["telegram", "123", "Hello"]);
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("Missing TELEGRAM_BOT_TOKEN");
});

test("CLI reports a Telegram rejection", () => {
  const result = runCli(["telegram", "123", "Hello"], {
    TELEGRAM_BOT_TOKEN: "fixture-bot-token",
    TEST_TELEGRAM_REPLY: "rejected",
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("Telegram API request failed: Chat not found");
});

test("CLI redacts the configured token from a Telegram error", () => {
  const result = runCli(["telegram", "123", "Hello"], {
    TELEGRAM_BOT_TOKEN: "fixture-bot-token",
    TEST_TELEGRAM_REPLY: "token-in-error",
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString().trim()).toBe("Telegram API request failed: Rejected [redacted]");
});

test("CLI returns a readable error for a malformed Telegram response", () => {
  const result = runCli(["telegram", "123", "Hello"], {
    TELEGRAM_BOT_TOKEN: "fixture-bot-token",
    TEST_TELEGRAM_REPLY: "invalid",
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString().trim()).toBe(
    "Telegram API request failed: Telegram returned an unexpected response (HTTP 502)",
  );
});
