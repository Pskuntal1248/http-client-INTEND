import { blankRequest, type Workspace } from '../types';

export const ONBOARDING_STORAGE_KEY = 'intend-onboarding';
const version = 1;
type OnboardingStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function hasCompletedOnboarding(storage?: OnboardingStorage): boolean {
  try {
    const saved = JSON.parse(
      (storage ?? window.localStorage).getItem(ONBOARDING_STORAGE_KEY) || 'null',
    );
    return saved?.version === version && saved.completed === true;
  } catch {
    return false;
  }
}

export function completeOnboarding(storage?: OnboardingStorage): boolean {
  try {
    (storage ?? window.localStorage).setItem(
      ONBOARDING_STORAGE_KEY,
      JSON.stringify({ version, completed: true }),
    );
    return true;
  } catch {
    return false;
  }
}

export const QUICKSTART_URL = 'https://jsonplaceholder.typicode.com/posts/1';

export function firstRequestDraft() {
  return {
    ...blankRequest('Getting started'),
    name: 'Fetch a sample post',
    url: QUICKSTART_URL,
  };
}

// Creates drafts only. No server, account, credentials, response, or traffic is simulated.
export function sampleWorkspace(name = 'INTEND sample'): Workspace {
  const environmentId = crypto.randomUUID();
  const read = blankRequest('Sample API');
  read.name = '1. Read items';
  read.url = '{{BASE_URL}}/items';
  read.environmentId = environmentId;
  read.notes =
    'Sample draft: no server is bundled and this request has not been sent. Start your own local API and set BASE_URL in Environments. Review the endpoint before choosing Send.';

  const create = blankRequest('Sample API');
  create.name = '2. Create an item';
  create.method = 'POST';
  create.url = '{{BASE_URL}}/items';
  create.environmentId = environmentId;
  create.headers = [
    { key: 'Content-Type', value: 'application/json', enabled: true, secret: false },
  ];
  create.body = JSON.stringify({ name: 'My first item' }, null, 2);
  create.notes =
    'Sample draft: POST can change server data. Replace this example body for your API and explicitly choose Send only after reviewing it. Nothing runs automatically.';

  return {
    version: 1,
    name,
    requests: [read, create],
    environments: [
      {
        id: environmentId,
        name: 'Sample local API',
        values: [{ key: 'BASE_URL', value: 'http://localhost:8080', enabled: true, secret: false }],
      },
    ],
    selectedEnvironment: environmentId,
  };
}
