# mcp-send

Send Telegram messages from a terminal or an MCP client using one shared TypeScript implementation. The project demonstrates how a CLI, a local MCP server, and an HTTP MCP server can expose the same operation. The HTTP server uses Clerk OAuth to control access to the Telegram tool.

## Architecture

```mermaid
flowchart LR
    Terminal[Terminal] --> CLI[Commander CLI]
    LocalClient[Local MCP client] -->|stdio| Local[Local MCP server]
    HTTPClient[HTTP MCP client] -->|Streamable HTTP| Remote[Remote MCP server]
    HTTPClient -->|Sign-in and consent| Clerk[Clerk OAuth]
    Remote -->|Verify access token and audience| Clerk
    CLI --> Core[Shared core]
    Local --> Core
    Remote --> Core
    Core -->|sendMessage| Telegram[Telegram Bot API]
```

Shared core checks the chat ID and message with Zod, builds the Telegram request, and validates the reply. Each entry point handles its own input and output. The Remote MCP server reads the bot token from its environment and exposes a stable `/mcp` endpoint.

| Layer                 | Technology                                           |
| --------------------- | ---------------------------------------------------- |
| Runtime and workspace | Bun, TypeScript, Bun workspaces                      |
| CLI and validation    | Commander, Zod                                       |
| MCP servers           | MCP TypeScript SDK 1.x, stdio, Hono, Streamable HTTP |
| External services     | Clerk OAuth, Telegram Bot API                        |
| Development checks    | Bun test, TypeScript, Oxlint, Oxfmt                  |

## Repository layout

```text
apps/
  remote-mcp/     HTTP MCP server, Clerk OAuth, and integration test
packages/
  cli/            Terminal command
  core/           Telegram operation and Zod schemas
  local-mcp/      Local MCP server over stdio
tests/            CLI and Local MCP tests, plus a fake Telegram API fixture
.env.example      Environment variable template
bun.lock          Locked dependency versions
```

## Get started

Install [Bun](https://bun.sh/docs/installation). The repo was verified with Bun **1.4.5**, which is recorded in `package.json`. For live messaging, you also need a [Telegram bot token](https://core.telegram.org/bots/tutorial#obtain-your-bot-token) and a chat the bot can message. For a direct message, start a conversation with the bot first. Remote MCP additionally needs a Clerk development instance and an MCP client that supports OAuth.

From the root of your checkout, install the locked dependencies and copy the environment template.

```sh
bun install --frozen-lockfile
cp .env.example .env
```

Fill in the values for the entry points you plan to run. Keep the real values in `.env` or your process environment.

| Variable                | Used by                  | Value                                                                                      |
| ----------------------- | ------------------------ | ------------------------------------------------------------------------------------------ |
| `TELEGRAM_BOT_TOKEN`    | CLI and both MCP servers | Token from BotFather                                                                       |
| `CLERK_PUBLISHABLE_KEY` | Remote MCP               | Publishable key from your Clerk instance                                                   |
| `CLERK_SECRET_KEY`      | Remote MCP               | Secret key from the same Clerk instance                                                    |
| `PORT`                  | Remote MCP               | Optional, defaults to `3000`                                                               |
| `HOST`                  | Remote MCP               | Optional bind address, defaults to `127.0.0.1`                                             |
| `MCP_RESOURCE_URL`      | Remote MCP               | Optional OAuth audience and public resource URL, defaults to `http://localhost:<PORT>/mcp` |

### CLI

Open the help menu to check the command syntax.

```sh
bun run dev:cli --help
```

The following example sends a **real message** once you replace `YOUR_CHAT_ID` with a chat ID your bot can reach. The `--` also lets you pass a negative group chat ID.

```sh
bun run dev:cli telegram -- 'YOUR_CHAT_ID' 'Hello from mcp-send'
```

### Local MCP over stdio

Configure your MCP client to launch the local server with the checkout as its working directory. Bun then loads the project's `.env`. The client starts the server as a child process and communicates with it through standard input and output. In Codex, add this entry to the checkout's `.codex/config.toml` and replace the two absolute paths. [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.mcp-send-local]
command = "/absolute/path/to/bun"
args = ["run", "packages/local-mcp/src/index.ts"]
cwd = "/absolute/path/to/mcp-send"
```

Reopen the MCP client and inspect its tools. `telegram` takes a string `chatId` and a string `message`. Calling it will send a real message with your configured bot.

### Remote MCP and Clerk OAuth

1. In your Clerk development instance, register `http://localhost:3000/mcp` under **Agents → MCP servers**. If you configured `MCP_RESOURCE_URL`, register that exact URL and use it in your client configuration. Enable **Include Audience** under your OAuth application settings if it is off, and allow the client registration method your client supports. [Clerk local MCP setup](https://clerk.com/docs/expressjs/guides/ai/mcp/connect-mcp-client) · [Clerk OAuth audience checks](https://clerk.com/docs/guides/configure/auth-strategies/oauth/verify-oauth-tokens)
2. Start the HTTP server from the root of the checkout.

   ```sh
   bun run dev:remote-mcp
   ```

3. Add the HTTP URL to your MCP client. For Codex, use this entry in `.codex/config.toml`.

   ```toml
   [mcp_servers.mcp-send-remote]
   url = "http://localhost:3000/mcp"
   ```

4. In Codex, run `codex mcp login mcp-send-remote` from the checkout and complete Clerk sign-in in your browser. Open a fresh Codex session and type `/mcp` to check that the server exposes `telegram`. Listing tools is enough to verify sign-in without sending a message. [Codex OAuth sign-in](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

To see the OAuth challenge before signing in, make a request in a separate terminal. The server responds `401 Unauthorized` with a `WWW-Authenticate` header pointing to `/.well-known/oauth-protected-resource/mcp`.

```sh
curl -i -X POST http://localhost:3000/mcp
```

The Telegram bot token stays on the server. A Clerk access token authorizes MCP requests, while the Telegram bot token authorizes calls from shared core to Telegram. If you previously registered a token-bearing MCP URL, update the registration and client config to use `/mcp` and sign in again.

## Testing and code checks

```sh
bun run test
bun run typecheck
bun run lint
bun run format:check
```

Use `bun run format` to apply formatting. The tests run with fixtures and disable automatic `.env` loading. They cover CLI output and errors, Local MCP tool discovery over stdio, and Remote MCP tool discovery and calls over HTTP. The OAuth checks cover the challenge, discovery document, audience passed to Clerk, and accepted and rejected requests. Clerk verification and Telegram replies are mocked. A browser sign-in with your Clerk account and a real Telegram delivery are separate manual checks.

## Current limitations

- This is a learning project intended for local development. Production deployment and multi-user access policies have not been verified.
- Remote MCP uses stateless JSON responses over Streamable HTTP. It listens on loopback by default and checks the request host and origin against the configured resource URL.
- Remote MCP uses one configured bot. A user with a valid Clerk token for this resource can use that bot. Per-user chat permissions, application rate limits, and delivery auditing are outside this project.
- Telegram delivery depends on the bot's permissions in the destination chat. An automated test confirms request handling with fake replies.
