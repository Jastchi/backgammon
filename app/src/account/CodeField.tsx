import type { ComponentProps } from 'react';
import { Field } from '../ui';

/** For typing a sign-in code. */
export const CodeField = (props: Omit<ComponentProps<typeof Field>, 'placeholder'>) => (
  <Field title placeholder="XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoComplete="off" {...props} />
);
