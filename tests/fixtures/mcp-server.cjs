// A tiny MCP server for the tests
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');

const server = new McpServer({ name: 'fixture', version: '1.0.0' });
server.tool('echo', 'Repeats', { text: z.string(), times: z.number().optional() }, async (args) => ({ content: [{ type: 'text', text: `${JSON.stringify(args)} ${process.env.FIXTURE_KEY || 'no-key'}` }] }));
server.tool('break', 'Fails', {}, async () => ({ isError: true, content: [{ type: 'text', text: 'quebrou' }] }));
server.connect(new StdioServerTransport());
