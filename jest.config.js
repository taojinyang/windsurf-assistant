module.exports = {
  testMatch: ["**/tests/**/*.test.js"],
  testPathIgnorePatterns: ["/node_modules/", "/dist/"],
  coverageDirectory: "coverage",
  collectCoverageFrom: [
    "tools/**/*.js",
    "plugins/dao-proxy-pro/vendor/**/core/adapters.js",
    "plugins/dao-proxy-pro/vendor/**/core/budget.js",
    "plugins/dao-proxy-pro/vendor/**/core/resilience.js",
  ],
};
