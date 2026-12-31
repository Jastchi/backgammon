// The app imports './rules' without an extension, as its bundler expects; this lets plain node follow along.
// Usage: node --import ./test/resolve.mjs --test test/
import { registerHooks } from 'node:module';

// What only exists on a phone or in a browser, reduced to what the store needs.
const NATIVE = ['react-native', '@react-native-async-storage/async-storage', 'expo-secure-store', 'expo-router', 'expo-crypto'];

registerHooks({
  resolve(specifier, context, next) {
    if (NATIVE.includes(specifier)) return next(new URL('./native.ts', import.meta.url).href, context);
    const bare = specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier);
    return next(bare ? `${specifier}.ts` : specifier, context);
  },
});
