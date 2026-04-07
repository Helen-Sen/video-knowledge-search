import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { Pool } from "pg";

import { searchVideosTool, searchVideos } from "./tools/search.js";
import { searchByTitleTool, searchByTitle } from "./tools/searchByTitle.js";
import { listFiltersTool, listFilters } from "./tools/listFilters.js";

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME || "postgres",
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD,
});

const server = new Server(
  { name: "youtube-search", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [searchVideosTool, searchByTitleTool, listFiltersTool],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    let text: string;

    switch (name) {
      case "search_videos":
        text = await searchVideos(pool, args as Parameters<typeof searchVideos>[1]);
        break;
      case "search_by_title":
        text = await searchByTitle(pool, args as Parameters<typeof searchByTitle>[1]);
        break;
      case "list_filters":
        text = await listFilters(pool);
        break;
      default:
        return {
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }

    return { content: [{ type: "text", text }] };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Server is running — stderr only to avoid corrupting stdio protocol
  process.stderr.write("youtube-search MCP server running\n");
}

main().catch((err) => {
  process.stderr.write(`Fatal: ${err}\n`);
  process.exit(1);
});
