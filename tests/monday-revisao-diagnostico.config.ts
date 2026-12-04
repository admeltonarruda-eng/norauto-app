// Diagnóstico isolado: sem plugins da aplicação, dotenv, rede ou banco.
export default {
  test: { environment: 'node', include: ['src/lib/monday.test.js', 'src/lib/formato-ambiguo.test.ts', 'src/lib/base-consumo.test.ts', 'tests/monday-revisao-diagnostico.test.ts'], exclude: ['**/.claude/**', '**/node_modules/**'] },
};
