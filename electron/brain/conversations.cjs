/**
 * Shu Chat conversations, stored locally in the app data (`data.chats`).
 * Pure functions over the store data so they are easy to test.
 */
const crypto = require('crypto');
const { TOOL_SPECS } = require('./tools.cjs');

const MAX_CHATS = 200;
const MAX_MESSAGES = 400;
const TITLE_MAX = 48;
const MOODS = ['feliz', 'rindo', 'triste', 'confusa', 'envergonhada', 'surpresa', 'pensativa', 'animada'];

const iso = (now) => new Date(now).toISOString();

function getChat(data, id) {
  return (data.chats || []).find((c) => c.id === id) || null;
}

function createChat(data, { model, think = false } = {}, now = Date.now()) {
  data.chats = data.chats || [];
  const chat = { id: `c_${crypto.randomBytes(6).toString('hex')}`, title: 'Nova conversa', titled: false, model: model || null, think: !!think, createdAt: iso(now), updatedAt: iso(now), messages: [] };
  data.chats.push(chat);
  if (data.chats.length > MAX_CHATS) {
    data.chats.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    data.chats.splice(0, data.chats.length - MAX_CHATS);
  }
  return chat;
}

function appendMessage(data, chatId, msg, now = Date.now()) {
  const chat = getChat(data, chatId);
  if (!chat) return null;
  const message = { id: `${msg.role[0]}_${crypto.randomBytes(5).toString('hex')}`, timestamp: iso(now), ...msg };
  chat.messages.push(message);
  if (chat.messages.length > MAX_MESSAGES) chat.messages.splice(0, chat.messages.length - MAX_MESSAGES);
  if (!chat.titled && msg.role === 'user' && msg.text?.trim()) {
    const clean = msg.text.trim().replace(/\s+/g, ' ');
    chat.title = clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1).trimEnd()}…` : clean;
    chat.titled = true;
  }
  chat.updatedAt = iso(now);
  return message;
}

function listChats(data) {
  return [...(data.chats || [])]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ id, title, updatedAt, model }) => ({ id, title, updatedAt, model }));
}

function deleteChat(data, id) {
  const i = (data.chats || []).findIndex((c) => c.id === id);
  if (i < 0) return false;
  data.chats.splice(i, 1);
  return true;
}

function buildSystemPrompt(data, { now = new Date() } = {}) {
  const en = data.shu?.language === 'en';
  const memories = (data.memories || []).slice(-20).map((m) => `- ${m.text}`).join('\n');
  const tasks = (data.tasks || []).filter((t) => !t.done).slice(0, 10).map((t) => `- ${t.title}`).join('\n');
  const tools = Object.entries(TOOL_SPECS).map(([n, s]) => `- ${n}: ${s.description}`).join('\n');
  return `${data.shu?.personality || 'Você é a Shu, uma assistente que vive no notch do computador.'}

Usuário: ${data.profile?.userName || 'usuário'}
Agora: ${now.toLocaleString(en ? 'en-US' : 'pt-BR')}

O que você sabe sobre o usuário:
${memories || '(nada ainda)'}

Tarefas abertas:
${tasks || '(nenhuma)'}

Ferramentas que você pode usar (só estas; nunca invente outras nem comandos de terminal):
${tools}

Regras:
- ${en ? 'Reply in English.' : 'Responda em português do Brasil.'}
- Seja direta e calorosa; 1 a 4 frases, a menos que peçam detalhes. Use Markdown quando ajudar.
- Use uma ferramenta só quando o usuário pedir uma ação; depois diga o que fez.
- Se não souber algo, diga que não sabe. Você roda offline, sem internet.
- Opcional: termine com [mood:x], x em ${MOODS.join(', ')}.`;
}

module.exports = { createChat, appendMessage, listChats, deleteChat, getChat, buildSystemPrompt, MAX_CHATS, MAX_MESSAGES, MOODS };
