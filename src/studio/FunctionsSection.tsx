import { useState, type FormEvent } from 'react';
import type { CustomFunctionItem } from '../types';

const EMPTY = { name: '', trigger: '', target: '' };
const FIELDS = [
  ['name', 'Nome', 'Meu painel'],
  ['trigger', 'Quando eu disser', 'abrir painel'],
  ['target', 'Abrir este site ou programa', 'https://… ou C:/app.exe'],
] as const;

export function FunctionsSection({ items, save }: { items: CustomFunctionItem[]; save: (items: CustomFunctionItem[]) => Promise<void> }) {
  const [form, setForm] = useState(EMPTY);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const target = form.target.trim();
    await save([...items, { id: `cf_${Date.now()}`, name: form.name.trim(), trigger: form.trigger.trim().toLowerCase(), actionType: /^https?:/i.test(target) ? 'url' : 'app', target }]);
    setForm(EMPTY);
  };

  return (
    <div className="cf-pane">
      <h3>Comandos seus</h3>
      <p className="lead">Ensine uma frase e o que ela abre. Funciona por voz e por texto.</p>
      <form className="cf-mock" onSubmit={add}>
        {FIELDS.map(([key, label, placeholder]) => (
          <label key={key} className="cf-row">
            <b>{label}</b>
            <input required pattern=".*\S.*" className="studio-input" style={{ width: 320 }} placeholder={placeholder} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
          </label>
        ))}
        <button type="submit" className="cf-primary" style={{ alignSelf: 'flex-end' }}>Salvar comando</button>
      </form>
      {items.length > 0 && (
        <div className="cf-mock">
          {items.map((f) => (
            <div key={f.id} className="cf-row">
              <div style={{ flex: 1, minWidth: 0 }}><b>{f.name}</b><div className="sub" style={{ overflowWrap: 'anywhere' }}>“{f.trigger}” abre {f.target}</div></div>
              <button type="button" className="cf-ghost" aria-label={`Apagar ${f.name}`} onClick={() => save(items.filter((x) => x.id !== f.id))}>Apagar</button>
              <button type="button" className="cf-subtle" onClick={() => window.shuAPI?.openApp(f.target)}>Testar</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
