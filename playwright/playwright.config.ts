import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'node:path';

// Carregado aqui porque o config é lido antes de tudo (inclusive do globalSetup).
// Para trocar de ambiente (local, develop...), altere as variáveis do .env
dotenv.config({ path: path.resolve(import.meta.dirname, '.env'), quiet: true });

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',

  // ADICIONADO: Tempo máximo para as validações com 'expect'
  expect: {
    timeout: 10000,
  },

  globalSetup: './setup/auth.setup.ts',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    // baseURL: 'http://localhost:3000',
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173',
    // Relativo a este arquivo, não à pasta de onde o comando roda. O globalSetup grava aqui
    storageState: path.resolve(import.meta.dirname, '.auth/user.json'),

    // Evidências da falha no relatório: linha do tempo, screenshot e vídeo
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',

    // O backend responde as validações no idioma do navegador
    locale: 'pt-BR',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /\.global\.spec\.ts$/,
    },

    // Testes que mudam uma configuração da empresa inteira (ex.: ligar a NFC-e, que faz o PDV
    // perguntar "CPF na nota?"): rodam depois dos outros, para não atrapalhar os que estão em paralelo.
    // Para rodar só eles: npx playwright test --project=global --no-deps
    {
      name: 'global',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /\.global\.spec\.ts$/,
      dependencies: ['chromium'],
      // Um de cada vez: dois arquivos globais mexendo na mesma configuração ao mesmo tempo se atrapalham
      // (ex.: um desliga a indústria da empresa enquanto o outro está usando o menu industrial).
      workers: 1,
    },

    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    // },

    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    // },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  // webServer: {
  //   command: 'npm run start',
  //   url: 'http://localhost:3000',
  //   reuseExistingServer: !process.env.CI,
  // },
});
