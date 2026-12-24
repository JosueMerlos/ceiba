// Zod compiles its object parsers with `new Function` when it can, and even probing for it is a violation of a policy
// without 'unsafe-eval'. Setting its global configuration here, without importing it, keeps it out of the startup code.
(globalThis as { __zod_globalConfig?: object }).__zod_globalConfig = { jitless: true };
