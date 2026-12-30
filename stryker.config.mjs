export default {
  testRunner: "vitest",
  vitest: {
    configFile: "vitest.config.ts",
    related: true,
  },
  mutate: ["src/domain/opticalScale.ts"],
  incremental: true,
  timeoutMS: 3000,
  reporters: ["clear-text", "progress"],
  concurrency: 6,
};
