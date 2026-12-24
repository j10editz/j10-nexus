/**
 * Telegram message numbers are small and repeat across bots and chats, but the inbox
 * accepts each ID once per business. The suffix (the update ID for incoming messages)
 * keeps them apart and stays the same when Telegram delivers an update again.
 */
export const telegramMessageKey = (
  chatId: string | number,
  messageId: string | number,
  suffix: string | number = Date.now(),
) => `${chatId}:${messageId}:${suffix}`;

/** The database already has this exact update. */
export const isDuplicateMessage = (error: { code?: string } | null) => error?.code === "23505";
