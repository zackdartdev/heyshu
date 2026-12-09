/** Turns the JSON Schema of an MCP tool into the subset the local model's grammar understands. */
const BASIC = ['string', 'number', 'integer', 'boolean', 'null'];
const MAX_DEPTH = 4;
const MAX_PROPS = 16;
const primitive = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** Follows a local "#/$defs/Name" reference and a single allOf. */
function resolve(s, defs) {
  const name = /^#\/(?:\$defs|definitions)\/([^/]+)$/.exec(s?.$ref || '')?.[1];
  if (name && Object.hasOwn(defs, name)) return defs[name];
  return s?.allOf?.length === 1 ? { ...s.allOf[0], ...s } : s;
}

function convert(raw, depth, defs = {}) {
  const s = resolve(raw, defs);
  if (!s || typeof s !== 'object' || depth > MAX_DEPTH) return { type: 'string' };
  const description = typeof s.description === 'string' ? { description: s.description.slice(0, 160) } : {};
  if ('const' in s && primitive(s.const)) return { const: s.const, ...description };
  if (Array.isArray(s.enum)) {
    const values = s.enum.filter(primitive).slice(0, 50);
    return values.length ? { enum: values, ...description } : { type: 'string', ...description };
  }
  const union = s.oneOf || s.anyOf;
  if (Array.isArray(union) && union.length) return { oneOf: union.slice(0, 4).map((x) => convert(x, depth + 1, defs)), ...description };
  if (Array.isArray(s.type)) {
    const types = s.type.slice(0, 4).map((type) => convert({ ...s, type, description: undefined }, depth, defs));
    return { oneOf: types, ...description };
  }
  if (s.type === 'array') return { type: 'array', items: convert(s.items, depth + 1, defs), ...description };
  if (s.type === 'object' || s.properties) return { ...convertObject(s, depth, defs), ...description };
  return { type: BASIC.includes(s.type) ? s.type : 'string', ...description };
}

/** The grammar requires every property, so optional ones also accept null (dropped before the call). */
function convertObject(s, depth, defs) {
  const required = new Set(Array.isArray(s.required) ? s.required : []);
  const entries = Object.entries(s.properties || {}).sort(([a], [b]) => required.has(b) - required.has(a)).slice(0, MAX_PROPS);
  if (!entries.length) return { type: 'object', additionalProperties: { type: 'string' } };
  const properties = entries.map(([key, value]) => {
    const inner = convert(value, depth + 1, defs);
    return [key, required.has(key) ? inner : { oneOf: [{ type: 'null' }, inner] }];
  });
  return { type: 'object', properties: Object.fromEntries(properties) };
}

/** Undefined when the tool takes no arguments. */
function toLocalSchema(inputSchema) {
  return Object.keys(inputSchema?.properties || {}).length ? convertObject(inputSchema, 0, { ...inputSchema.definitions, ...inputSchema.$defs }) : undefined;
}

function dropNulls(value) {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, dropNulls(v)]));
}

module.exports = { toLocalSchema, dropNulls };
