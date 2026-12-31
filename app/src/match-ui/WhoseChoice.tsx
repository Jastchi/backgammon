import type { Color } from '../rules';
import { Choice } from '../ui';

export type Whose = 'both' | 'you' | 'them';
/** Whether what `by` did is among what is shown. */
export const includes = (whose: Whose, by: Color, you: Color) => whose === 'both' || (whose === 'you') === (by === you);

/** Both players, or one of them. */
export const WhoseChoice = ({ label, value, onChange, them }: { label: string; value: Whose; onChange: (whose: Whose) => void; them: string }) => (
  <Choice label={label} value={value} onChange={onChange} options={[['both', 'Both'], ['you', 'You'], ['them', them]]} />
);
