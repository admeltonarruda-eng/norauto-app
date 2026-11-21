import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { ROBOT_STATUS } from "../../robot-agent";
import { readRobots } from "../robots";

export default defineTool({
  name: "list_robots",
  title: "Consultar robôs autorizados",
  description: "List up to 50 physical robots accessible to the signed-in user, honoring maintenance permission and active branch restrictions; use offset for subsequent pages.",
  inputSchema: {
    status: z.enum(ROBOT_STATUS).optional().describe("Only robots with this status."),
    includeInactive: z.boolean().optional().describe("Include inactive robots; defaults to false."),
    offset: z.number().int().min(0).max(100000).default(0).describe("Zero-based offset for a 50-record page."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (filter, ctx) => {
    const rows = await readRobots(ctx, filter);
    return {
      content: [{ type: "text", text: JSON.stringify({ robots: rows, offset: filter.offset, pageSize: 50, mayHaveMore: rows.length === 50 }) }],
      structuredContent: { robots: rows, offset: filter.offset, pageSize: 50, mayHaveMore: rows.length === 50 },
    };
  },
});