/**
 * Shu Chat conversations, stored locally in the app data (`data.chats`).
 * Pure functions over the store data so they are easy to test.
 */
const crypto = require('crypto');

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
  // Kept short and action-first on purpose: with the brain-eval cases, a long prompt with rules at
  // the end (and a second listing of the functions, which node-llama-cpp already documents in
  // Qwen's native format) made Qwen3 0.6B describe actions instead of calling them (2/8 vs 6/8).
  const lang = en ? 'Reply in English, directly and warmly.' : 'Responda em português do Brasil, de forma direta e calorosa.';
  return `Você é a Shu, assistente do PC. Use as funções sempre que o usuário pedir uma ação no PC. Nunca diga que fez algo sem chamar a função. ${lang}

${data.shu?.personality || ''}

Usuário: ${data.profile?.userName || 'usuário'}. Agora: ${now.toLocaleString(en ? 'en-US' : 'pt-BR')}.
Memórias:
${memories || '(nenhuma)'}
Tarefas abertas:
${tasks || '(nenhuma)'}`.replace(/\n{3,}/g, '\n\n');
}

module.exports = { createChat, appendMessage, listChats, deleteChat, getChat, buildSystemPrompt, MAX_CHATS, MAX_MESSAGES, MOODS };
