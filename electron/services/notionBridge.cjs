const NOTION_VERSION = '2022-06-28';

async function notionFetch(token, endpoint, options = {}) {
  if (!token) throw new Error('Token da integração do Notion não configurado.');
  const res = await fetch(`https://api.notion.com/v1${endpoint}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Notion API erro ${res.status}`);
  }
  return data;
}

function extractTitle(item) {
  if (!item) return 'Sem título';
  if (item.title && Array.isArray(item.title)) {
    return item.title.map((t) => t.plain_text).join('') || 'Sem título';
  }
  const props = item.properties || {};
  for (const key of Object.keys(props)) {
    const prop = props[key];
    if (prop?.type === 'title' && Array.isArray(prop.title)) {
      const txt = prop.title.map((t) => t.plain_text).join('');
      if (txt) return txt;
    }
  }
  return 'Sem título';
}

function extractStatusAndDate(item) {
  const props = item.properties || {};
  let done = false;
  let status = '';
  let due = '';
  let priority = 'medium';

  for (const key of Object.keys(props)) {
    const p = props[key];
    if (p.type === 'checkbox') {
      done = Boolean(p.checkbox);
    } else if (p.type === 'status' && p.status) {
      status = p.status.name || '';
      if (/done|conclu|feito|finaliz/i.test(status)) done = true;
    } else if (p.type === 'select' && p.select) {
      const n = p.select.name || '';
      if (/alta|high|urgente/i.test(n)) priority = 'high';
      else if (/baixa|low/i.test(n)) priority = 'low';
      else if (!status) status = n;
    } else if (p.type === 'date' && p.date?.start) {
      due = p.date.start;
    }
  }
  return { done, status, due, priority };
}

async function testConnection(token) {
  const me = await notionFetch(token, '/users/me');
  const search = await notionFetch(token, '/search', {
    method: 'POST',
    body: { page_size: 20 },
  });
  const databases = (search.results || [])
    .filter((r) => r.object === 'database')
    .map((db) => ({
      id: db.id,
      title: extractTitle(db),
      url: db.url,
    }));
  const pages = (search.results || [])
    .filter((r) => r.object === 'page')
    .map((p) => {
      const meta = extractStatusAndDate(p);
      return {
        id: p.id,
        title: extractTitle(p),
        url: p.url,
        lastEdited: p.last_edited_time,
        ...meta,
      };
    });

  return {
    ok: true,
    botName: me.name || 'Shu Notion Integration',
    workspaceName: me.bot?.workspace_name || 'Meu Workspace Notion',
    databases,
    pages,
  };
}

async function syncNotionData(notionCfg) {
  if (!notionCfg?.token) {
    return { ok: false, error: 'Token do Notion não informado.' };
  }

  const info = await testConnection(notionCfg.token);
  let dbTasks = [];

  if (notionCfg.tasksDatabaseId) {
    try {
      const q = await notionFetch(notionCfg.token, `/databases/${notionCfg.tasksDatabaseId}/query`, {
        method: 'POST',
        body: { page_size: 25 },
      });
      dbTasks = (q.results || []).map((p) => {
        const meta = extractStatusAndDate(p);
        return {
          id: `notion_${p.id}`,
          notionId: p.id,
          title: extractTitle(p),
          url: p.url,
          done: meta.done,
          priority: meta.priority,
          due: meta.due || 'Notion',
          source: 'notion',
          status: meta.status,
          createdAt: p.created_time,
        };
      });
    } catch (err) {
      console.warn('[Notion] Database query failed, falling back to search pages:', err.message);
    }
  }

  return {
    ok: true,
    workspaceName: info.workspaceName,
    databases: info.databases,
    pages: info.pages,
    tasks: dbTasks,
    syncedAt: new Date().toISOString(),
  };
}

async function createNotionItem(notionCfg, { title, databaseId, due }) {
  if (!notionCfg?.token) throw new Error('Notion não conectado.');
  const targetDb = databaseId || notionCfg.tasksDatabaseId;
  if (!targetDb) {
    throw new Error('Selecione um Database ID do Notion nas configurações para criar itens lá.');
  }

  // Inspect DB properties to find exact title property name
  const db = await notionFetch(notionCfg.token, `/databases/${targetDb}`);
  let titleProp = 'Name';
  let dateProp = null;
  for (const [k, v] of Object.entries(db.properties || {})) {
    if (v.type === 'title') titleProp = k;
    if (v.type === 'date' && !dateProp) dateProp = k;
  }

  const properties = {
    [titleProp]: {
      title: [{ text: { content: title } }],
    },
  };
  if (due && dateProp && /^\d{4}-\d{2}-\d{2}/.test(due)) {
    properties[dateProp] = { date: { start: due } };
  }

  const created = await notionFetch(notionCfg.token, '/pages', {
    method: 'POST',
    body: {
      parent: { database_id: targetDb },
      properties,
    },
  });

  return {
    id: `notion_${created.id}`,
    notionId: created.id,
    title,
    url: created.url,
    done: false,
    source: 'notion',
  };
}

module.exports = {
  testConnection,
  syncNotionData,
  createNotionItem,
};
