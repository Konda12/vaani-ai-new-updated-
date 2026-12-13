import { api } from "./api";

interface WebMCPTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

interface NavigatorWithModelContext extends Navigator {
  modelContext?: {
    registerTool?: (tool: WebMCPTool) => void;
  };
}

export function registerVaaniFlowWebMCPTools(): number {
  const tools: WebMCPTool[] = [
    {
      name: "vaaniflow_ask_agent",
      description: "Send a natural-language Telugu, Hindi, or English kirana command to the VaaniFlow multi-agent ADK orchestrator.",
      inputSchema: {
        type: "object",
        properties: {
          message: { type: "string" },
          language: { type: "string", enum: ["en-IN", "te-IN", "hi-IN"] },
        },
        required: ["message"],
      },
      execute: async (args) =>
        api.agentChat({
          message: String(args.message ?? ""),
          language: String(args.language ?? "en-IN"),
        }),
    },
    {
      name: "vaaniflow_list_products",
      description: "List all store inventory items with prices, units, and stock levels.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => api.products(),
    },
    {
      name: "vaaniflow_list_customers",
      description: "List all customers with outstanding balances and credit limits.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => api.customers(),
    },
    {
      name: "vaaniflow_list_orders",
      description: "List recent store orders with quantities, amounts, payment modes, and statuses.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => api.orders(),
    },
    {
      name: "vaaniflow_list_payments",
      description: "List recorded customer payments.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => api.payments(),
    },
    {
      name: "vaaniflow_get_udhaar",
      description: "Get customer udhaar (credit) dues and debit/credit ledger entries.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => api.udhaar(),
    },
    {
      name: "vaaniflow_get_alerts",
      description: "Get active low-stock and high-credit-utilization alerts.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => api.alerts(),
    },
  ];

  const nav = navigator as NavigatorWithModelContext;
  if (nav.modelContext?.registerTool) {
    for (const tool of tools) {
      try {
        nav.modelContext.registerTool(tool);
      } catch {
        // Ignore duplicate registration on HMR
      }
    }
  }
  (window as unknown as { __vaaniflowWebMCP?: WebMCPTool[] }).__vaaniflowWebMCP = tools;
  return tools.length;
}
