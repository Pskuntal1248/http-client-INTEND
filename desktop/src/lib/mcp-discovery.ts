export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown> };
export function mcpTools(result: unknown): { tools: McpTool[]; nextCursor: string } {
  if (!result || typeof result !== 'object') throw Error('MCP result must an object');
  const root = result as Record<string, unknown>;
  if (root.error) throw Error('MCP returned an error. No tools loaded');
  const data = root.result as Record<string, unknown> | undefined;
  if (!data || !Array.isArray(data.tools) || data.tools.length > 100)
    throw Error('Tool discovery requires tools array,at most100 per explicit page');
  const names = new Set<string>();
  const tools = data.tools.map((item) => {
    if (!item || typeof item !== 'object') throw Error('Invalid tool definition');
    const t = item as Record<string, unknown>;
    if (
      typeof t.name !== 'string' ||
      !t.name.trim() ||
      t.name.length > 200 ||
      /[\x00-\x1f\x7f]/.test(t.name) ||
      names.has(t.name)
    )
      throw Error('Missing,duplicate or invalid tool name');
    names.add(t.name);
    if (
      !t.inputSchema ||
      typeof t.inputSchema !== 'object' ||
      Array.isArray(t.inputSchema) ||
      JSON.stringify(t.inputSchema).length > 65536
    )
      throw Error('Bounded inputSchema object required');
    if (
      t.description !== undefined &&
      (typeof t.description !== 'string' || t.description.length > 16000)
    )
      throw Error('Tool description bound16000');
    return {
      name: t.name,
      description: typeof t.description === 'string' ? t.description : '',
      inputSchema: t.inputSchema as Record<string, unknown>,
    };
  });
  if (
    data.nextCursor !== undefined &&
    (typeof data.nextCursor !== 'string' || data.nextCursor.length > 4096)
  )
    throw Error('Cursor must bounded text');
  return { tools, nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : '' };
}
export function mcpToolParams(tool: McpTool, text: string): string {
  if (new TextEncoder().encode(text).length > 60000) throw Error('Tool arguments bound60000bytes');
  const args = JSON.parse(text);
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw Error('Tool arguments must object');
  return JSON.stringify({ name: tool.name, arguments: args }, null, 2);
}
