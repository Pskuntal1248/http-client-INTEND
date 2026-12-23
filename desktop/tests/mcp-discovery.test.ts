import { describe, it, expect } from 'vitest';
import { mcpTools, mcpToolParams } from '../src/lib/mcp-discovery';
describe('MCP discovery', () => {
  it('preserves untrusted definitions and exact typed arguments without executing', () => {
    const d = mcpTools({
      result: {
        tools: [
          {
            name: 'inspect',
            description: 'literal <script>fixture</script>',
            inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
          },
        ],
        nextCursor: 'next',
      },
    });
    expect(d.nextCursor).toBe('next');
    expect(d.tools[0].description).toContain('<script>');
    expect(JSON.parse(mcpToolParams(d.tools[0], '{"id":"explicit"}'))).toEqual({
      name: 'inspect',
      arguments: { id: 'explicit' },
    });
  });
  it('refuses missing duplicate malformed and oversized definitions without truncation', () => {
    for (const bad of [
      { error: {} },
      {
        result: {
          tools: [
            { name: 'x', inputSchema: {} },
            { name: 'x', inputSchema: {} },
          ],
        },
      },
      { result: { tools: [{ name: 'x', inputSchema: [] }] } },
      { result: { tools: Array(101).fill({ name: 'x', inputSchema: {} }) } },
    ])
      expect(() => mcpTools(bad)).toThrow();
    const t = { name: 'x', description: '', inputSchema: {} };
    for (const text of ['[]', 'null', '1', '{"x":', 'x'.repeat(60001)])
      expect(() => mcpToolParams(t, text)).toThrow();
  });
});
