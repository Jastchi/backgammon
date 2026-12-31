// Web only for now: the installed app needs its own link to the site before phones let it use the same passkeys.
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { Platform } from 'react-native';
import { api } from '../api';
import type { Proof } from '../contract';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';

export const canUsePasskeys = Platform.OS === 'web' && browserSupportsWebAuthn();

/** Browsers explain failures to developers, not to players. */
async function ask<V>(work: Promise<V>): Promise<V> {
  try {
    return await work;
  } catch (e) {
    const { name } = e as Error;
    if (name === 'InvalidStateError') throw new Error('This device already has a passkey for your account.');
    // Browsers do not say which of the two it was.
    if (name === 'NotAllowedError') throw new Error('No passkey was used. It was cancelled, or there is none on this device.');
    throw new Error('Your browser could not use a passkey. Try again, or use a sign-in code.');
  }
}
export const answerPasskey = async (question: Promise<PublicKeyCredentialRequestOptionsJSON>) => ask(startAuthentication({ optionsJSON: await question }));
export const createPasskey = async (proof?: Proof) => api.addPasskey(await ask(startRegistration({ optionsJSON: await api.passkeyOptions() })), proof);
export const signInWithPasskey = async () => api.signInWithPasskey(await answerPasskey(api.signInOptions()));
