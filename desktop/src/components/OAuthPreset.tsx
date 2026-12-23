import { Wrench } from 'lucide-react';

export const oauthPresets = [
  {
    id: 'google',
    name: 'Google',
    authorization: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
  },
  {
    id: 'microsoft',
    name: 'Microsoft identity',
    authorization: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  },
];

// Google mark from FirebaseUI. Microsoft mark from Lobe Icons.
const identityMarks = {
  google: new URL('../assets/providers/google.svg', import.meta.url).href,
  microsoft: new URL('../assets/providers/microsoft.svg', import.meta.url).href,
};

export function IdentityMark({ id }: { id: keyof typeof identityMarks }) {
  return (
    <span className="provider-mark" aria-hidden="true">
      <img src={identityMarks[id]} alt="" />
    </span>
  );
}

export function OAuthPresetLabel({ name, id }: { name: string; id: string }) {
  return (
    <span className="provider-label">
      {id === 'google' || id === 'microsoft' ? (
        <IdentityMark id={id} />
      ) : (
        <Wrench size={14} aria-hidden="true" />
      )}
      {name}
    </span>
  );
}
