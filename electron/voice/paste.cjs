/**
 * Types dictated text into whatever app has focus: put it on the clipboard, send Ctrl+V
 * (Cmd+V on macOS), then give the user's clipboard back. Same technique as commercial dictation tools.
 */
const RESTORE_AFTER_MS = 300;

async function pasteText(text, { clipboard, sendPaste, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const value = String(text || '');
  if (!value.trim()) return { ok: false, empty: true };
  const previous = clipboard.readText();
  let ok = true;
  let error;
  try {
    clipboard.writeText(value);
    await sendPaste();
    await wait(RESTORE_AFTER_MS);
  } catch (err) {
    ok = false;
    error = String(err?.message || err);
  } finally {
    clipboard.writeText(previous);
  }
  return ok ? { ok } : { ok, error };
}

module.exports = { pasteText, RESTORE_AFTER_MS };
