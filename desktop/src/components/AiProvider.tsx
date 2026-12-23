import { Server } from 'lucide-react';
// Provider marks: Lobe Icons (OpenAI, Claude, Gemini) and OpenRouter's official glyph.
const openAiMark = new URL('../assets/providers/openai.svg', import.meta.url).href;
const claudeMark = new URL('../assets/providers/claude.svg', import.meta.url).href;
const geminiMark = new URL('../assets/providers/gemini.svg', import.meta.url).href;
const openRouterMark = new URL('../assets/providers/openrouter.svg', import.meta.url).href;
const openRouterDarkMark = new URL('../assets/providers/openrouter-dark.svg', import.meta.url).href;

export const localAiEndpoint = 'http://localhost:11434/v1';

export const aiProviders = {
  openai: {
    name: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    models: ['gpt-5-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano'],
    mark: openAiMark,
  },
  anthropic: {
    name: 'Anthropic',
    endpoint: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
    mark: claudeMark,
  },
  gemini: {
    name: 'Google Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.1-flash-lite'],
    mark: geminiMark,
  },
  openrouter: {
    name: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    models: ['openrouter/auto'],
    mark: openRouterMark,
  },
  custom: { name: 'Local / custom', endpoint: '', models: [], mark: '' },
};

export function aiProvider(value: string | undefined) {
  return value && Object.hasOwn(aiProviders, value)
    ? aiProviders[value as keyof typeof aiProviders]
    : aiProviders.custom;
}

export function ProviderLabel({ id }: { id: keyof typeof aiProviders }) {
  const provider = aiProviders[id];
  return (
    <span className="provider-label" data-provider={id}>
      {provider.mark ? (
        <span className="provider-mark" aria-hidden="true">
          <img src={provider.mark} alt="" />
          {id === 'openrouter' && (
            <img src={openRouterDarkMark} className="provider-mark-dark" alt="" />
          )}
        </span>
      ) : (
        <Server size={15} aria-hidden="true" />
      )}
      <span>{provider.name}</span>
    </span>
  );
}

export const aiProviderIds = Object.keys(aiProviders) as (keyof typeof aiProviders)[];
