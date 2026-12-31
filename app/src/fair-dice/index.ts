// This phone's part in fair dice: it keeps the secret list, checks what the server says before showing a number, and
// shows its number by itself whenever a roll waits for it.
export { act } from './act';
export { create, join, newSecret, ownText, rematch } from './invites';
export { dropSecrets, isFairMatch, madeFor, runningSecrets, sealOf, seedFor, seedOf } from './memory';
export { forget, moveIn, moveOut } from './move';
export { watchDice } from './watch';
