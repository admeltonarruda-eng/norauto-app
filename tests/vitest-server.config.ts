// Server-function unit tests use mocks without the application RPC transform.
export default {
  resolve: { alias: { '@': new URL('../src', import.meta.url).pathname } },
  test: { globals: false },
};