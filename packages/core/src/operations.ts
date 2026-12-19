import {
  telegramMessageOptionsSchema,
  telegramMessageOutputSchema,
  telegramSendMessageRequestSchema,
  telegramSendMessageResponseSchema,
  type TelegramMessageOptions,
  type TelegramMessageOutput,
} from "./schemas";

export async function sendTelegramMessage(
  input: TelegramMessageOptions,
): Promise<TelegramMessageOutput> {
  const { botToken, chatId, message } = telegramMessageOptionsSchema.parse(input);
  const body = telegramSendMessageRequestSchema.parse({
    chat_id: chatId,
    text: message,
  });

  const response = await fetch(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
    },
  ).catch(() => {
    throw new Error("Could not reach Telegram");
  });

  const data = telegramSendMessageResponseSchema.parse(await response.json());
  if (!response.ok || !data.ok || !data.result) {
    const statusDetail = response.ok ? "" : response.statusText;
    const detail = data.description || statusDetail || "Telegram message request failed";
    throw new Error(detail.replaceAll(botToken, "[redacted]"));
  }

  return telegramMessageOutputSchema.parse({
    ok: true,
    chatId,
    messageId: data.result.message_id,
  });
}
