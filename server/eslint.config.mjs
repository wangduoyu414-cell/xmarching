import tseslint from 'typescript-eslint';
export default tseslint.config({ ignores: ['src/generated/**', 'dist/**', 'node_modules/**'] }, ...tseslint.configs.recommended,
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } }, { rules: { '@typescript-eslint/no-explicit-any': 'error', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } });
