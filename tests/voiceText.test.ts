import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { matchesWake } = require('../electron/voice/wake.cjs');
const { cleanDictation } = require('../electron/voice/cleanup.cjs');
const { VOICE_MODELS, asrForRam, modelFiles } = require('../electron/voice/catalog.cjs');

describe('wake word', () => {
  it('accepts the wake phrase and its phonetic variants, returning the command', () => {
    expect(matchesWake('Ei Shu.')).toEqual({ matched: true, rest: '' });
    expect(matchesWake('hey shu')).toEqual({ matched: true, rest: '' });
    expect(matchesWake('Ei xu, abre o Spotify.')).toEqual({ matched: true, rest: 'abre o Spotify.' });
    expect(matchesWake('Oi, Shu! Que horas são?')).toEqual({ matched: true, rest: 'Que horas são?' });
    expect(matchesWake('Hey Shoe open Spotify')).toEqual({ matched: true, rest: 'open Spotify' });
    expect(matchesWake('E aí, Chu, tudo bem?').matched).toBe(true);
    // what Whisper actually wrote for "Ei Shu" in the spike
    expect(matchesWake('Aixo, abre o Spotify.')).toEqual({ matched: true, rest: 'abre o Spotify.' });
    expect(matchesWake('Eixo, abre os patifai')).toEqual({ matched: true, rest: 'abre os patifai' });
  });

  it('ignores lookalikes in ordinary speech', () => {
    for (const s of ['vai chover amanhã', 'fui no shopping', 'eu chutei a bola', 'ele mostrou o show', 'Shu é legal', '']) {
      expect(matchesWake(s).matched, s).toBe(false);
    }
  });
});

describe('dictation cleanup', () => {
  it('drops fillers, applies spoken punctuation and capitalises', () => {
    expect(cleanDictation('é... então vírgula amanhã a gente vê ponto final', 'pt-BR')).toBe('Então, amanhã a gente vê.');
    expect(cleanDictation('hum você vem ponto de interrogação', 'pt-BR')).toBe('Você vem?');
    expect(cleanDictation('oi nova linha tudo bem', 'pt-BR')).toBe('Oi\nTudo bem');
    expect(cleanDictation('primeiro novo parágrafo segundo', 'pt-BR')).toBe('Primeiro\n\nSegundo');
    expect(cleanDictation('hello comma world period', 'en')).toBe('Hello, world.');
    // what Whisper returned in the real dictation test
    expect(cleanDictation('Teste de ditado vírgula tudo certo por aqui ponto final.', 'pt-BR')).toBe('Teste de ditado, tudo certo por aqui.');
  });

  it('keeps clean text as it is and handles empty input', () => {
    expect(cleanDictation('Reunião às 10h com a Ana.', 'pt-BR')).toBe('Reunião às 10h com a Ana.');
    expect(cleanDictation('   ', 'pt-BR')).toBe('');
  });
});

describe('voice catalog', () => {
  it('pins every file with a size and a sha256', () => {
    for (const [id, m] of Object.entries<any>(VOICE_MODELS)) {
      expect(m.repo, id).toMatch(/^csukuangfj\//);
      for (const f of m.files) {
        expect(f.sha256, `${id}/${f.name}`).toMatch(/^[0-9a-f]{64}$/);
        expect(f.bytes).toBeGreaterThan(0);
      }
    }
  });

  it('uses a female voice by default in both languages', () => {
    const { voiceFor } = require('../electron/voice/catalog.cjs');
    expect(voiceFor('pt-BR')).toBe('piper-pt_BR-dii');
    expect(voiceFor('en')).toBe('piper-en_US-amy');
  });

  it('picks Whisper small on 16 GB+ and base below', () => {
    expect(asrForRam(8)).toBe('whisper-base');
    expect(asrForRam(16)).toBe('whisper-small');
    expect(asrForRam(32)).toBe('whisper-small');
  });

  it('lists download urls under the model folder', () => {
    const files = modelFiles('whisper-base', 'C:/v');
    expect(files.map((f: any) => f.url)).toContain('https://huggingface.co/csukuangfj/sherpa-onnx-whisper-base/resolve/main/base-encoder.int8.onnx');
    expect(files[0].dest.replace(/\\/g, '/')).toMatch(/^C:\/v\/whisper-base\//);
  });
});
