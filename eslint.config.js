// ESLint flat config (CommonJS — package.json is not "type": "module").
'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
    {
        ignores: ['node_modules/**', 'data/**', 'js/vendor/video.js/**'],
    },
    js.configs.recommended,
    {
        files: ['js/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                ...globals.browser,
                videojs: 'readonly',
            },
        },
        rules: {
            'no-undef': 'warn',
            'no-unused-vars': ['warn', { args: 'none' }],
        },
    },
    {
        files: ['eslint.config.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'commonjs',
            globals: globals.node,
        },
    },
    {
        files: ['test/**/*.mjs', 'tools/**/*.mjs'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                ...globals.node,
                fetch: 'readonly',
                AbortSignal: 'readonly',
            },
        },
        rules: {
            'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
        },
    },
];
