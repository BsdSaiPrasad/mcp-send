import { Command } from "commander";
import { sendTelegramMessage } from "mcp-send-core";

const program = new Command();

program
  .name("mcp-send")
  .description("mcp-send tutorial CLI")
  .command("telegram")
  .description("Send a Telegram message")
  .argument("<chatId>", "Telegram chat ID")
  .argument("<message>", "Message text to send")
  .action(async (chatId: string, message: string) => {
    const token = process.env.TELEGRAM_BOT_TOKEN;

    if (!token) {
      throw new Error("Missing TELEGRAM_BOT_TOKEN environment variable.");
    }

    if (!chatId) {
      throw new Error("Missing Telegram chat ID.");
    }

    if (!message) {
      throw new Error("Missing Telegram message text.");
    }

    try {
      const result = await sendTelegramMessage({ botToken: token, chatId, message });
      console.log(`Sent Telegram message to chat ${result.chatId}.`);
      console.log(`Telegram message ID: ${result.messageId}`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Telegram API request failed: ${detail}`);
    }
  });

await program.parseAsync(process.argv).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
