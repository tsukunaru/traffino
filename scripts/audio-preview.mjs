// Capture the same mixer and local recordings as a playable shift.
process.argv.push('--audio');
await import('./browser-smoke.mjs');
